const express = require('express');
const router = express.Router();
const { supabase } = require('../config/supabase');

const DEFAULT_SETTINGS = {
  free_shipping_threshold: 999,
  standard_shipping_charge: 99,
  new_product_duration_days: 30,
  low_stock_threshold_default: 5,
};

function parseSettingNumber(rawValue, fallback, allowZero = false) {
  const num = Number(rawValue);
  if (!Number.isFinite(num)) return fallback;
  if (allowZero ? num < 0 : num <= 0) return fallback;
  return num;
}

router.get('/', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('store_settings')
      .select('key, value');

    if (error) {
      return res.json(DEFAULT_SETTINGS);
    }

    const map = {};
    (data || []).forEach((row) => {
      map[row.key] = row.value;
    });

    res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({
      free_shipping_threshold: parseSettingNumber(
        map.free_shipping_threshold,
        DEFAULT_SETTINGS.free_shipping_threshold,
        true
      ),
      standard_shipping_charge: DEFAULT_SETTINGS.standard_shipping_charge,
      new_product_duration_days: parseSettingNumber(
        map.new_product_duration_days,
        DEFAULT_SETTINGS.new_product_duration_days
      ),
      low_stock_threshold_default: parseSettingNumber(
        map.low_stock_threshold_default,
        DEFAULT_SETTINGS.low_stock_threshold_default,
        true
      ),
    });
  } catch (err) {
    res.json(DEFAULT_SETTINGS);
  }
});

module.exports = router;
