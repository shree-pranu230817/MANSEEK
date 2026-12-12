import { create } from "zustand";
import { persist } from "zustand/middleware";
import { useCart } from "./cart";

export type Address = {
  id: string;
  full_name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
};

export type User = {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: "customer" | "admin";
  addresses?: Address[];
};

type AuthState = {
  user: User | null;
  token: string | null;
  login: (user: User, token: string) => void;
  logout: () => void;
  clearSession: () => void;
  isAuthed: () => boolean;
  isAdmin: () => boolean;
};

export function isTokenExpired(token: string | null | undefined): boolean {
  if (!token || typeof token !== "string") return true;
  const parts = token.split(".");
  if (parts.length !== 3) return true;
  try {
    const base64 = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const payload = JSON.parse(atob(padded));
    if (typeof payload.exp !== "number") return false;
    return payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

const getInitialAuth = () => {
  try {
    const val = localStorage.getItem("manseek-auth");
    if (val) {
      const parsed = JSON.parse(val);
      const token = parsed.state?.token || null;
      if (token && isTokenExpired(token)) {
        localStorage.removeItem("manseek-token");
        return { user: null, token: null };
      }
      return {
        user: parsed.state?.user || null,
        token,
      };
    }
  } catch (e) {
    console.error("Error reading initial auth state:", e);
  }
  return { user: null, token: null };
};

const initialAuth = getInitialAuth();

export const useAuth = create<AuthState>()(
  persist(
    (set, get) => ({
      user: initialAuth.user,
      token: initialAuth.token,
      login: (user, token) => {
        localStorage.setItem("manseek-token", token);
        set({ user, token });
      },
      logout: () => {
        localStorage.removeItem("manseek-token");
        useCart.getState().clearCart();
        set({ user: null, token: null });
      },
      clearSession: () => {
        localStorage.removeItem("manseek-token");
        set({ user: null, token: null });
      },
      isAuthed: () => {
        const token = get().token;
        return Boolean(token) && !isTokenExpired(token);
      },
      isAdmin: () => get().user?.role === "admin" && !isTokenExpired(get().token),
    }),
    { name: "manseek-auth" },
  ),
);
