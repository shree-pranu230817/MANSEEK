import { useEffect, useState } from "react";

export type StoreSettings = {
  free_shipping_threshold: number;
  standard_shipping_charge: number;
  new_product_duration_days: number;
  low_stock_threshold_default: number;
};

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  free_shipping_threshold: 999,
  standard_shipping_charge: 99,
  new_product_duration_days: 30,
  low_stock_threshold_default: 5,
};

let cachedSettings: StoreSettings | null = null;
let inflightPromise: Promise<StoreSettings> | null = null;

export async function fetchStoreSettings(force = false): Promise<StoreSettings> {
  if (!force && cachedSettings) return cachedSettings;
  if (!force && inflightPromise) return inflightPromise;

  inflightPromise = fetch(`${import.meta.env.VITE_API_URL}/settings`)
    .then((res) => (res.ok ? res.json() : DEFAULT_STORE_SETTINGS))
    .then((data) => {
      const threshold = Number(data?.free_shipping_threshold);
      const charge = Number(data?.standard_shipping_charge);
      const normalized: StoreSettings = {
        free_shipping_threshold:
          Number.isFinite(threshold) && threshold >= 0
            ? threshold
            : DEFAULT_STORE_SETTINGS.free_shipping_threshold,
        standard_shipping_charge:
          Number.isFinite(charge) && charge >= 0
            ? charge
            : DEFAULT_STORE_SETTINGS.standard_shipping_charge,
        new_product_duration_days:
          Number(data?.new_product_duration_days) ||
          DEFAULT_STORE_SETTINGS.new_product_duration_days,
        low_stock_threshold_default:
          Number.isFinite(Number(data?.low_stock_threshold_default))
            ? Number(data.low_stock_threshold_default)
            : DEFAULT_STORE_SETTINGS.low_stock_threshold_default,
      };
      cachedSettings = normalized;
      return normalized;
    })
    .catch(() => DEFAULT_STORE_SETTINGS)
    .finally(() => {
      inflightPromise = null;
    });

  return inflightPromise;
}

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings>(
    cachedSettings || DEFAULT_STORE_SETTINGS,
  );

  useEffect(() => {
    let active = true;
    fetchStoreSettings(true).then((s) => {
      if (active) setSettings(s);
    });
    return () => {
      active = false;
    };
  }, []);

  return settings;
}

export function calculateShipping(
  subtotal: number,
  freeShippingThreshold: number,
  standardCharge = DEFAULT_STORE_SETTINGS.standard_shipping_charge,
): number {
  if (subtotal <= 0) return 0;
  return subtotal >= freeShippingThreshold ? 0 : standardCharge;
}
