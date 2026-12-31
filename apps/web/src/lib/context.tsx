import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { Currency } from "@shared-soundz/core";
import { apiFetch, type BootstrapDto, type ProductDto, type UserDto } from "./api.ts";

export interface CartItem {
  productId: string;
  name: string;
  image: string;
  priceNgn: number;
  priceUsd: number;
  stock: number;
  quantity: number;
}

interface AppContextValue {
  path: string;
  navigate: (to: string) => void;
  currency: Currency;
  setCurrency: (c: Currency) => void;
  bootstrap: BootstrapDto | undefined;
  bootstrapLoading: boolean;
  bootstrapError: boolean;
  refetchBootstrap: () => void;
  user: UserDto | null;
  authLoading: boolean;
  refetchUser: () => void;
  logout: () => Promise<void>;
  cart: CartItem[];
  addToCart: (product: ProductDto, quantity?: number) => void;
  updateCartQty: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  cartCount: number;
}

const AppContext = createContext<AppContextValue | null>(null);

/** Where each kind of account does its work. */
export const homeFor = (role: string | undefined): string =>
  role === "admin" ? "/admin" : role === "teacher" ? "/teach" : role ? "/account" : "/login";

const CART_STORAGE_KEY = "ssmc_cart_v1";
const CURRENCY_STORAGE_KEY = "ssmc_currency_v1";

function preferredScrollBehavior(): ScrollBehavior {
  if (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return "auto";
  }
  return "smooth";
}

export function AppProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();

  const [path, setPath] = useState<string>(() => window.location.pathname + window.location.search);
  const [currency, setCurrencyState] = useState<Currency>(() => {
    const saved = localStorage.getItem(CURRENCY_STORAGE_KEY);
    return saved === "USD" ? "USD" : "NGN";
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem(CART_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname + window.location.search);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  }, [cart]);

  const setCurrency = useCallback((c: Currency) => {
    setCurrencyState(c);
    localStorage.setItem(CURRENCY_STORAGE_KEY, c);
  }, []);

  const navigate = useCallback((to: string) => {
    if (to.startsWith("#")) {
      const el = document.querySelector(to);
      if (el) el.scrollIntoView({ behavior: preferredScrollBehavior() });
      return;
    }
    const [routePart, hashPart] = to.split("#");
    const target = routePart || "/";
    if (target !== window.location.pathname + window.location.search) {
      window.history.pushState({}, "", to);
      setPath(target);
    }
    if (hashPart) {
      window.setTimeout(() => {
        document.getElementById(hashPart)?.scrollIntoView({ behavior: preferredScrollBehavior() });
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }, []);

  const bootstrapQuery = useQuery({
    queryKey: ["bootstrap"],
    queryFn: () => apiFetch<BootstrapDto>("/api/bootstrap"),
    staleTime: 30_000,
  });

  const authQuery = useQuery({
    queryKey: ["auth-me"],
    queryFn: () => apiFetch<{ user: UserDto | null }>("/api/auth/me"),
    staleTime: 60_000,
  });

  const logout = useCallback(async () => {
    await apiFetch("/api/auth/logout", { method: "POST" });
    await queryClient.invalidateQueries({ queryKey: ["auth-me"] });
    navigate("/");
  }, [navigate, queryClient]);

  const addToCart = useCallback((product: ProductDto, quantity = 1) => {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === product.id);
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id
            ? { ...i, quantity: Math.min(product.stock, i.quantity + quantity) }
            : i,
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          image: product.images[0] ?? "/images/accessories.jpg",
          priceNgn: product.priceNgn,
          priceUsd: product.priceUsd,
          stock: product.stock,
          quantity: Math.min(product.stock, quantity),
        },
      ];
    });
  }, []);

  const updateCartQty = useCallback((productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) =>
        i.productId === productId ? { ...i, quantity: Math.min(i.stock, quantity) } : i,
      ),
    );
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const cartCount = useMemo(() => cart.reduce((s, i) => s + i.quantity, 0), [cart]);

  const value = useMemo<AppContextValue>(
    () => ({
      path,
      navigate,
      currency,
      setCurrency,
      bootstrap: bootstrapQuery.data,
      bootstrapLoading: bootstrapQuery.isLoading,
      bootstrapError: bootstrapQuery.isError,
      refetchBootstrap: () => {
        void queryClient.invalidateQueries({ queryKey: ["bootstrap"] });
      },
      user: authQuery.data?.user ?? null,
      authLoading: authQuery.isLoading,
      refetchUser: () => {
        void queryClient.invalidateQueries({ queryKey: ["auth-me"] });
      },
      logout,
      cart,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      cartCount,
    }),
    [
      path,
      navigate,
      currency,
      setCurrency,
      bootstrapQuery.data,
      bootstrapQuery.isLoading,
      bootstrapQuery.isError,
      authQuery.data?.user,
      authQuery.isLoading,
      logout,
      cart,
      addToCart,
      updateCartQty,
      removeFromCart,
      clearCart,
      cartCount,
      queryClient,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
