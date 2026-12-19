const { supabase } = require('../config/supabase');

/**
 * Adjust stock for a product / variant and record audit movement
 */
const adjustStock = async ({ productId, variantId = null, delta, reason = 'manual_adjustment', orderId = null, note = null, userId = null }) => {
  try {
    // 1. Fetch current product
    const { data: product, error: prodErr } = await supabase
      .from('products')
      .select('id, stock, size_stock')
      .eq('id', productId)
      .single();

    if (prodErr || !product) {
      throw new Error(`Product ${productId} not found: ${prodErr?.message}`);
    }

    let stockAfter = Math.max(0, (product.stock || 0) + delta);
    let movementStockAfter = stockAfter;

    // 2. If variant specified, adjust variant stock atomically (CAS) and recompute parent totals
    if (variantId) {
      let updatedVariant = null;
      const maxAttempts = delta < 0 ? 3 : 1;

      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const { data: variant } = await supabase
          .from('product_variants')
          .select('id, stock, size')
          .eq('id', variantId)
          .single();

        if (!variant) break;

        const currentVStock = Number(variant.stock || 0);
        if (delta < 0 && currentVStock < Math.abs(delta)) {
          throw new Error(`Insufficient variant stock (${currentVStock} available)`);
        }

        const vStockAfter = Math.max(0, currentVStock + delta);
        let updateQuery = supabase
          .from('product_variants')
          .update({ stock: vStockAfter, updated_at: new Date().toISOString() })
          .eq('id', variantId);

        if (delta < 0) {
          updateQuery = updateQuery.eq('stock', currentVStock).gte('stock', Math.abs(delta));
        }

        const { data: casRow, error: casErr } = await updateQuery.select('id, stock').single();
        if (!casErr && casRow) {
          updatedVariant = casRow;
          movementStockAfter = casRow.stock;
          break;
        }
      }

      if (updatedVariant) {
        const { data: allVariants } = await supabase
          .from('product_variants')
          .select('size, stock, is_active')
          .eq('product_id', productId);

        if (Array.isArray(allVariants) && allVariants.length > 0) {
          const nextSizeStock = {};
          let totalVariantStock = 0;
          allVariants.forEach((v) => {
            if (v.is_active === false) return;
            const qty = Math.max(0, Number(v.stock) || 0);
            totalVariantStock += qty;
            if (v.size) {
              nextSizeStock[v.size] = (nextSizeStock[v.size] || 0) + qty;
            }
          });
          const nextSizes = Object.entries(nextSizeStock)
            .filter(([, qty]) => qty > 0)
            .map(([s]) => s);
          stockAfter = totalVariantStock;
          await supabase
            .from('products')
            .update({ stock: stockAfter, size_stock: nextSizeStock, sizes: nextSizes })
            .eq('id', productId);
        } else {
          await supabase
            .from('products')
            .update({ stock: stockAfter })
            .eq('id', productId);
        }
      } else if (delta < 0) {
        throw new Error(`Concurrent stock conflict or missing variant ${variantId}`);
      } else {
        await supabase
          .from('products')
          .update({ stock: stockAfter })
          .eq('id', productId);
      }
    } else {
      // 3. Update main product stock atomically when deducting
      if (delta < 0) {
        const currentPStock = Number(product.stock || 0);
        if (currentPStock < Math.abs(delta)) {
          throw new Error(`Insufficient product stock (${currentPStock} available)`);
        }
        const { data: pCas, error: pErr } = await supabase
          .from('products')
          .update({ stock: currentPStock + delta })
          .eq('id', productId)
          .eq('stock', currentPStock)
          .gte('stock', Math.abs(delta))
          .select('id, stock')
          .single();
        if (pErr || !pCas) {
          throw new Error(`Concurrent stock conflict for product ${productId}`);
        }
        stockAfter = pCas.stock;
        movementStockAfter = stockAfter;
      } else {
        await supabase
          .from('products')
          .update({ stock: stockAfter })
          .eq('id', productId);
      }
    }

    // 4. Log to stock_movements
    const { data: movement, error: movErr } = await supabase
      .from('stock_movements')
      .insert([{
        product_id: productId,
        variant_id: variantId,
        delta,
        stock_after: movementStockAfter,
        reason,
        order_id: orderId,
        note,
        created_by: userId
      }])
      .select()
      .single();

    if (movErr) {
      console.warn('stock_movements log failed (table may require migration):', movErr.message);
    }

    return { success: true, stockAfter, movement };
  } catch (err) {
    console.error('adjustStock error:', err.message);
    throw err;
  }
};

/**
 * Deduct stock atomically when order payment is verified
 */
const deductOrderStock = async (orderId, items, userId = null) => {
  if (!items || !Array.isArray(items)) return;

  for (const item of items) {
    const qty = parseInt(item.quantity) || 1;
    const delta = -qty;

    try {
      let resolvedVariantId = item.variantId || null;
      if (!resolvedVariantId && item.productId && item.size) {
        let vQuery = supabase
          .from('product_variants')
          .select('id')
          .eq('product_id', item.productId)
          .eq('size', item.size)
          .neq('is_active', false);
        if (item.color) {
          vQuery = vQuery.eq('color', item.color);
        }
        const { data: matchedVariants } = await vQuery.limit(1);
        if (matchedVariants?.[0]?.id) {
          resolvedVariantId = matchedVariants[0].id;
        }
      }

      await adjustStock({
        productId: item.productId,
        variantId: resolvedVariantId,
        delta,
        reason: 'order_sale',
        orderId,
        note: `Order item purchased: ${item.name} (${item.color ? item.color + ' / ' : ''}${item.size || 'std'}) x${qty}`,
        userId
      });
    } catch (err) {
      console.error(`Failed to deduct inventory for item ${item.productId}:`, err.message);
    }
  }
};

/**
 * Fetch products and variants at or below their low_stock_threshold
 */
const getLowStockAlerts = async (defaultThreshold = 5) => {
  try {
    const { data: products, error } = await supabase
      .from('products')
      .select('id, name, slug, stock, low_stock_threshold, images, size_stock, categories(name)')
      .eq('is_active', true);

    if (error) throw error;

    const lowStockItems = [];
    products.forEach((p) => {
      const threshold = p.low_stock_threshold !== undefined && p.low_stock_threshold !== null
        ? p.low_stock_threshold
        : defaultThreshold;

      if ((p.stock || 0) <= threshold) {
        lowStockItems.push({
          ...p,
          threshold,
          alertType: p.stock === 0 ? 'OUT_OF_STOCK' : 'LOW_STOCK'
        });
      }
    });

    return lowStockItems;
  } catch (err) {
    console.error('getLowStockAlerts error:', err.message);
    return [];
  }
};

module.exports = {
  adjustStock,
  deductOrderStock,
  getLowStockAlerts
};

