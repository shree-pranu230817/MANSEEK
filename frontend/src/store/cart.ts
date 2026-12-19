import { create } from "zustand";
import { persist } from "zustand/middleware";

export type CartItem = {
  productId: string;
  variantId?: string;
  sku?: string;
  slug: string;
  name: string;
  image: string;
  price: number;
  size?: string;
  color?: string;
  quantity: number;
  maxStock?: number;
};

export function getCartItemKey(item: Pick<CartItem, "productId" | "variantId" | "color" | "size">) {
  return `${item.productId}::${item.variantId || ""}::${(item.color || "").toLowerCase()}::${item.size || "ONESIZE"}`;
}

type CartState = {
  items: CartItem[];
  addItem: (item: CartItem) => void;
  removeItem: (productId: string, size?: string, variantId?: string, color?: string) => void;
  updateQuantity: (productId: string, size: string | undefined, qty: number, variantId?: string, color?: string) => void;
  clearCart: () => void;
  totalItems: () => number;
  subtotal: () => number;
};

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      addItem: (item) =>
        set((state) => {
          const itemSize = item.size || "ONESIZE";
          const targetKey = getCartItemKey({ ...item, size: itemSize });
          const idx = state.items.findIndex((i) => getCartItemKey(i) === targetKey);
          if (idx >= 0) {
            const next = [...state.items];
            const limit = item.maxStock ?? next[idx].maxStock;
            const rawQty = next[idx].quantity + item.quantity;
            const clampedQty = limit !== undefined ? Math.min(rawQty, Math.max(0, limit)) : rawQty;
            next[idx] = { ...next[idx], quantity: clampedQty, ...(limit !== undefined ? { maxStock: limit } : {}) };
            return { items: next };
          }
          const initialQty =
            item.maxStock !== undefined ? Math.min(item.quantity, Math.max(1, item.maxStock)) : item.quantity;
          return { items: [...state.items, { ...item, size: itemSize, quantity: initialQty }] };
        }),
      removeItem: (productId, size, variantId, color) =>
        set((s) => ({
          items: s.items.filter((i) => {
            if (variantId !== undefined || color !== undefined) {
              return getCartItemKey(i) !== getCartItemKey({ productId, size, variantId, color });
            }
            return !(i.productId === productId && (i.size || "ONESIZE") === (size || "ONESIZE"));
          }),
        })),
      updateQuantity: (productId, size, qty, variantId, color) =>
        set((s) => ({
          items: s.items
            .map((i) => {
              const matches =
                variantId !== undefined || color !== undefined
                  ? getCartItemKey(i) === getCartItemKey({ productId, size, variantId, color })
                  : i.productId === productId && (i.size || "ONESIZE") === (size || "ONESIZE");
              if (!matches) return i;
              const maxAllowed = i.maxStock !== undefined ? Math.max(1, i.maxStock) : undefined;
              const nextQty = maxAllowed !== undefined ? Math.min(Math.max(1, qty), maxAllowed) : Math.max(1, qty);
              return { ...i, quantity: nextQty };
            })
            .filter((i) => i.quantity > 0),
        })),
      clearCart: () => set({ items: [] }),
      totalItems: () => get().items.reduce((a, i) => a + i.quantity, 0),
      subtotal: () => get().items.reduce((a, i) => a + i.quantity * i.price, 0),
    }),
    { name: "manseek-cart" },
  ),
);
