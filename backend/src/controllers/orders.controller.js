const { supabase } = require('../config/supabase');
const razorpayService = require('../services/razorpay.service');
const emailService = require('../services/email.service');
const inventoryService = require('../services/inventory.service');
const { v4: uuidv4 } = require('uuid');

const DEFAULT_FREE_SHIPPING_THRESHOLD = 999;
const STANDARD_SHIPPING_CHARGE = 99;

const roundCurrency = (val) => Math.round((Number(val) + Number.EPSILON) * 100) / 100;

const getFreeShippingThreshold = async () => {
  try {
    const { data: setting } = await supabase
      .from('store_settings')
      .select('value')
      .eq('key', 'free_shipping_threshold')
      .single();
    const parsed = Number(setting?.value);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  } catch (_) {}
  return DEFAULT_FREE_SHIPPING_THRESHOLD;
};

const createRazorpayOrder = async (req, res, next) => {
  try {
    const { items, addressId, shippingAddress, couponCode } = req.body;
    const userId = req.user?.userId;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ error: 'Order must contain at least one item' });
    }

    // Fetch product details & variants to calculate real subtotal and validate stock safely
    const productIds = [...new Set(items.map(i => i.productId))];
    const [{ data: products, error: prodErr }, { data: variants, error: varErr }, freeShippingThreshold] = await Promise.all([
      supabase.from('products').select('*').in('id', productIds),
      supabase.from('product_variants').select('*').in('product_id', productIds),
      getFreeShippingThreshold(),
    ]);

    if (prodErr) {
      console.error('Order product lookup failed:', prodErr.message, prodErr.code);
      throw prodErr;
    }
    if (varErr) {
      console.error('Order variant lookup failed:', varErr.message, varErr.code);
      throw varErr;
    }

    let subtotal = 0;
    const itemsSnapshot = [];

    for (const item of items) {
      const p = products?.find(prod => prod.id === item.productId);
      if (!p || p.is_active === false || (p.status && p.status !== 'published')) {
        return res.status(400).json({ error: `Product ${item.productId} is unavailable` });
      }

      const productVariants = (variants || []).filter(v => v.product_id === p.id && v.is_active !== false);
      let matchedVariant = null;

      if (item.variantId) {
        matchedVariant = productVariants.find(v => v.id === item.variantId);
        if (!matchedVariant) {
          return res.status(400).json({ error: `Selected variant for ${p.name} is unavailable` });
        }
      } else if (productVariants.length > 0) {
        matchedVariant = productVariants.find(v => {
          const sameSize = (v.size || 'ONESIZE') === (item.size || 'ONESIZE');
          const sameColor = !item.color || !v.color || v.color.toLowerCase() === item.color.toLowerCase();
          return sameSize && sameColor;
        });
        if (!matchedVariant) {
          return res.status(400).json({
            error: `Selected option (${item.color || 'Standard'} / ${item.size}) for ${p.name} is unavailable`
          });
        }
      }

      // Stock validation
      if (matchedVariant) {
        if ((matchedVariant.stock || 0) < item.quantity) {
          return res.status(400).json({
            error: `Insufficient stock for ${p.name} (${matchedVariant.color || item.color || 'Standard'} / ${matchedVariant.size}). Available: ${matchedVariant.stock || 0}`
          });
        }
      } else {
        const sizeStockQty = p.size_stock && item.size && p.size_stock[item.size] !== undefined
          ? Number(p.size_stock[item.size])
          : Number(p.stock || 0);
        if (sizeStockQty < item.quantity) {
          return res.status(400).json({
            error: `Insufficient stock for ${p.name} (${item.size}). Available: ${sizeStockQty}`
          });
        }
      }

      const rawPrice = matchedVariant
        ? (matchedVariant.sale_price_override ?? matchedVariant.price_override ?? p.sale_price ?? p.base_price)
        : (p.sale_price ?? p.base_price);
      const price = roundCurrency(rawPrice);
      if (!Number.isFinite(price) || price <= 0) {
        return res.status(400).json({ error: `Invalid product price for ${p.name}` });
      }
      if (!Number.isInteger(item.quantity) || item.quantity < 1) {
        return res.status(400).json({ error: `Invalid quantity for ${p.name}` });
      }
      subtotal = roundCurrency(subtotal + price * item.quantity);

      // Resolve colour-specific image if available
      const colorObj = Array.isArray(p.colors)
        ? p.colors.find(c => c.name?.toLowerCase() === (matchedVariant?.color || item.color || '').toLowerCase())
        : null;
      const itemImage = (Array.isArray(colorObj?.images) && colorObj.images[0]) || p.images?.[0] || '';

      itemsSnapshot.push({
        ...item,
        price,
        name: p.name,
        image: itemImage,
        color: matchedVariant?.color || item.color || null,
        size: matchedVariant?.size || item.size,
        sku: matchedVariant?.sku || item.sku || p.sku || null,
        variantId: matchedVariant?.id || item.variantId || null
      });
    }

    let discount = 0;
    if (couponCode) {
      const { data: coupon } = await supabase
        .from('coupons')
        .select('*')
        .eq('code', couponCode)
        .eq('is_active', true)
        .single();

      if (coupon && subtotal >= (coupon.min_order_value || 0)) {
        if (!coupon.expires_at || new Date(coupon.expires_at) > new Date()) {
          discount = roundCurrency(
            coupon.type === 'percentage'
              ? (subtotal * coupon.value / 100)
              : coupon.value
          );
        }
      }
    }

    const shipping_charge = subtotal >= freeShippingThreshold ? 0 : STANDARD_SHIPPING_CHARGE;
    const total = roundCurrency(Math.max(0, subtotal - discount + shipping_charge));

    if (total < 1) {
      return res.status(400).json({ error: 'Order total must be at least ₹1 for online payment.' });
    }

    // Fetch address or use shippingAddress for snapshot
    let address = null;
    if (addressId) {
      const { data: addr } = await supabase.from('addresses').select('*').eq('id', addressId).single();
      address = addr;
    } else if (shippingAddress) {
      address = shippingAddress;
    }

    if (!address) {
      return res.status(400).json({ error: 'Shipping address is required.' });
    }

    const receiptId = uuidv4();
    const amountPaise = Math.round(total * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
      return res.status(400).json({ error: 'Invalid order total for payment.' });
    }
    console.log('Creating Razorpay order:', {
      subtotal,
      discount,
      shipping_charge,
      totalInr: total,
      amountPaise,
      currency: 'INR',
      itemCount: itemsSnapshot.length,
    });

    let rzpOrder;
    try {
      rzpOrder = await razorpayService.createRazorpayOrder(total, receiptId);
    } catch (rzpErr) {
      const rzpDesc = rzpErr?.error?.description || rzpErr?.message || 'Unable to initialize Razorpay payment';
      const rzpStatus = rzpErr?.statusCode === 400 ? 400 : 502;
      console.error('Razorpay order creation failed:', {
        totalInr: total,
        amountPaise: Math.round(total * 100),
        statusCode: rzpErr?.statusCode,
        code: rzpErr?.error?.code,
        description: rzpDesc,
      });
      return res.status(rzpStatus).json({ error: `Payment gateway error: ${rzpDesc} (Order total: ₹${total})` });
    }

    // Insert pending order
    const { data: order, error } = await supabase.from('orders').insert([{
      user_id: userId,
      items: itemsSnapshot,
      address,
      subtotal,
      shipping_charge,
      discount,
      total,
      coupon_code: couponCode,
      razorpay_order_id: rzpOrder.id
    }]).select().single();

    if (error) {
      console.error('Order insert failed:', error.message, error.code);
      throw error;
    }

    res.json({
      id: rzpOrder.id,
      razorpay_order_id: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      order_id: order.id,
      order: order,
      receipt: order.id
    });
  } catch (error) {
    next(error);
  }
};

const verifyPayment = async (req, res, next) => {
  try {
    const razorpay_order_id = req.body.razorpay_order_id || req.body.razorpayOrderId;
    const razorpay_payment_id = req.body.razorpay_payment_id || req.body.razorpayPaymentId;
    const razorpay_signature = req.body.razorpay_signature || req.body.razorpaySignature;
    const order_id = req.body.order_id || req.body.orderId;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || !order_id) {
      return res.status(400).json({ error: 'Missing required payment verification fields' });
    }

    const isValid = razorpayService.verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature);
    if (!isValid) return res.status(400).json({ error: 'Invalid payment signature' });

    // Fetch existing order for ownership, order-id match, and idempotency
    const { data: existingOrder, error: fetchErr } = await supabase
      .from('orders')
      .select('*, users(name, email)')
      .eq('id', order_id)
      .single();

    if (fetchErr || !existingOrder) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (existingOrder.user_id && existingOrder.user_id !== req.user?.userId) {
      return res.status(403).json({ error: 'Unauthorized payment verification' });
    }

    if (existingOrder.razorpay_order_id && existingOrder.razorpay_order_id !== razorpay_order_id) {
      return res.status(400).json({ error: 'Razorpay order ID mismatch' });
    }

    // Idempotent guard: if already paid, do not deduct stock or increment coupon again
    if (existingOrder.payment_status === 'paid') {
      return res.json({
        orderId: existingOrder.id,
        orderNumber: existingOrder.order_number,
        order: existingOrder,
        alreadyVerified: true,
      });
    }

    // Conditional atomic update prevents concurrent duplicate callbacks from deducting twice
    const { data: order, error } = await supabase
      .from('orders')
      .update({
        payment_status: 'paid',
        status: 'confirmed',
        razorpay_payment_id,
        razorpay_signature
      })
      .eq('id', order_id)
      .neq('payment_status', 'paid')
      .select('*, users(name, email)')
      .single();

    if (error || !order) {
      const { data: alreadyPaid } = await supabase
        .from('orders')
        .select('*, users(name, email)')
        .eq('id', order_id)
        .single();
      if (alreadyPaid?.payment_status === 'paid') {
        return res.json({
          orderId: alreadyPaid.id,
          orderNumber: alreadyPaid.order_number,
          order: alreadyPaid,
          alreadyVerified: true,
        });
      }
      throw error || new Error('Failed to confirm order');
    }

    // ATOMIC INVENTORY DECREMENT WITH AUDIT TRAIL
    try {
      await inventoryService.deductOrderStock(order.id, order.items, req.user?.userId);
    } catch (invErr) {
      console.warn('Inventory deduction warning on order confirmation:', invErr.message);
    }

    // Update coupon usage if applicable
    if (order.coupon_code) {
      try {
        await supabase.rpc('increment_coupon_usage', { p_code: order.coupon_code });
      } catch (_) {}
    }

    // Send email confirmation (non-blocking so email issues never fail verified payments)
    if (order.users?.email) {
      try {
        await emailService.sendOrderConfirmation({
          to: order.users.email,
          name: order.users.name,
          orderNumber: order.order_number,
          items: order.items,
          total: order.total,
          address: order.address
        });
      } catch (emailErr) {
        console.warn('Order confirmation email warning:', emailErr.message);
      }
    }

    res.json({
      orderId: order.id,
      orderNumber: order.order_number,
      order: order
    });
  } catch (error) {
    next(error);
  }
};

const getUserOrders = async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('user_id', req.user.userId)
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json(data);
  } catch (error) {
    next(error);
  }
};

const getOrderById = async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .eq('id', req.params.id)
      .eq('user_id', req.user.userId)
      .single();
    if (error) throw error;
    res.json(data);
  } catch (error) {
    next(error);
  }
};

const trackOrder = async (req, res, next) => {
  try {
    const { orderNumber, email } = req.query;
    const { data, error } = await supabase
      .from('orders')
      .select('status, tracking_number, estimated_delivery, users!inner(email), guest_email')
      .eq('order_number', orderNumber)
      .single();

    if (error || !data) return res.status(404).json({ error: 'Order not found' });
    
    if (data.guest_email !== email && data.users?.email !== email) {
      return res.status(403).json({ error: 'Unauthorized to view this order' });
    }

    res.json({
      status: data.status,
      tracking_number: data.tracking_number,
      estimated_delivery: data.estimated_delivery
    });
  } catch (error) {
    next(error);
  }
};

// Customer Return Request
const requestOrderReturn = async (req, res, next) => {
  try {
    const { orderId, items, reason } = req.body;
    const userId = req.user?.userId;

    const { data: order } = await supabase
      .from('orders')
      .select('id, user_id, status')
      .eq('id', orderId)
      .single();

    if (!order || order.user_id !== userId) {
      return res.status(403).json({ error: 'Unauthorized return request' });
    }

    const { data: returnReq, error } = await supabase
      .from('order_returns')
      .insert([{
        order_id: orderId,
        user_id: userId,
        items,
        reason,
        status: 'requested'
      }])
      .select()
      .single();

    if (error) throw error;
    res.status(201).json(returnReq);
  } catch (error) {
    next(error);
  }
};

const markPaymentFailed = async (req, res, next) => {
  try {
    const { orderId, reason } = req.body;
    if (!orderId) return res.status(400).json({ error: 'Order ID is required' });

    const { data: existing } = await supabase
      .from('orders')
      .select('id, user_id, payment_status')
      .eq('id', orderId)
      .single();

    if (!existing || (existing.user_id && existing.user_id !== req.user?.userId)) {
      return res.status(404).json({ error: 'Order not found' });
    }

    if (existing.payment_status === 'paid') {
      return res.json({ status: 'paid' });
    }

    await supabase
      .from('orders')
      .update({
        payment_status: 'failed',
        notes: reason ? String(reason).slice(0, 500) : 'Payment failed or cancelled',
      })
      .eq('id', orderId)
      .eq('payment_status', 'unpaid');

    res.json({ status: 'failed' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createRazorpayOrder,
  verifyPayment,
  markPaymentFailed,
  getUserOrders,
  getOrderById,
  trackOrder,
  requestOrderReturn
};
