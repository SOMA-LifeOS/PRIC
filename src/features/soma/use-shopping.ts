"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { summarizeCart, type CartProduct } from "@/domain/cart";
import { operationsWorkspace } from "@/lib/supabase/client";
import { useCartStore } from "@/stores/cart.store";
import { recordError } from "@/repositories/soma-pric.repository";
import {
  emptyShopping, guestProducts, loadShopping, persistGuestProducts, saveSelection,
  type ShoppingChange,
} from "@/repositories/pric-shopping.repository";
import type { Profile } from "./model";

function mergeProducts(products: CartProduct[], selected: CartProduct[]) {
  if (!selected.length) return products;
  const index = new Map(products.map(product => [product.id, product]));
  for (const item of selected) {
    index.set(item.id, { ...item, imageUrl: index.get(item.id)?.imageUrl });
  }
  return [...index.values()];
}

// Workspace is keyed by the authentication nonce. No in-memory account data or
// pending mutation survives sign-out, including sign-out during a restore.
export function useShopping(member: Profile | null, products: CartProduct[]) {
  const guest = useCartStore();
  const { hydrated, hydrate } = guest;
  const [cache, setCache] = useState<CartProduct[]>([]);
  const [account, setAccount] = useState(emptyShopping);
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(!!member);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const nonce = member?.nonce;

  useEffect(() => {
    if (!hydrated) hydrate();
    if (!operationsWorkspace) setCache(guestProducts());
  }, [hydrated, hydrate]);

  useEffect(() => {
    if (!nonce) return;
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    void loadShopping(nonce, signal).then(snapshot => {
      if (signal.aborted) return;
      setAccount(snapshot);
      setError("");
    }).catch(cause => {
      if (!signal.aborted) setError(recordError(cause));
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [nonce, revision]);

  const deviceProducts = useMemo(() => mergeProducts(products, cache), [products, cache]);
  const deviceCart = useMemo(() => summarizeCart(deviceProducts, guest.lines), [deviceProducts, guest.lines]);
  const initial = useMemo(() => {
    const cart: CartProduct[] = [];
    const favorites = new Map<string, CartProduct>();
    const quantities: Record<string, number> = {};
    for (const entry of account.items.values()) {
      if (entry.kind === "cart") {
        cart.push(entry.product);
        quantities[entry.product.id] = entry.quantity;
      } else favorites.set(entry.product.id, entry.product);
    }
    return { cart, favorites, quantities };
  }, [account]);

  const lines = nonce ? initial.quantities : guest.lines;
  const catalog = useMemo(() => nonce ? mergeProducts(products, initial.cart) : deviceProducts,
    [nonce, products, initial.cart, deviceProducts]);
  const busy = loading || saving;
  const blocked = busy || !!error;

  function cacheGuest(next: CartProduct[]) {
    if (operationsWorkspace) return;
    setCache(next);
    persistGuestProducts(next);
  }

  async function change(changes: ShoppingChange[]): Promise<string> {
    if (!nonce || !changes.length) return "";
    if (locked.current || blocked) return error || "목록을 확인하고 있습니다. 잠시 후 다시 시도하세요.";
    locked.current = true;
    setSaving(true);
    let current = account;
    let pending = changes[0];
    try {
      for (const next of changes) {
        pending = next;
        current = await saveSelection(nonce, current, next);
        setAccount(current);
      }
      return "";
    } catch (cause) {
      const message = pending.product.productName + " · " + recordError(cause);
      setError(message);
      return message;
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  async function add(product: CartProduct, quantity: number) {
    if (nonce) return change([{ kind: "cart", product, quantity: (lines[product.id] ?? 0) + quantity }]);
    try {
      if (product.priceSource === "official-channel") cacheGuest([...cache.filter(item => item.id !== product.id), product]);
      guest.add(product.id, quantity);
      return "";
    } catch {
      return "이 기기에 장바구니를 저장하지 못했습니다. 저장 공간을 확인하세요.";
    }
  }

  function setQuantity(id: string, quantity: number) {
    if (!Number.isSafeInteger(quantity) || quantity < 0 || lines[id] === quantity) return;
    if (nonce) {
      const selected = account.items.get("cart:" + id);
      if (selected) void change([{ ...selected, quantity }]);
    } else {
      guest.setQuantity(id, quantity);
      if (quantity === 0) cacheGuest(cache.filter(item => item.id !== id));
    }
  }

  function clear() {
    if (nonce) void change(initial.cart.map(product => ({ kind: "cart", product, quantity: 0 })));
    else { guest.clear(); cacheGuest([]); }
  }

  return {
    catalog, lines, add, setQuantity, clear, busy, loading, error, blocked,
    reload: () => setRevision(value => value + 1),
    favorites: initial.favorites,
    toggle: (product: CartProduct) => change([{ kind: "favorite", product, quantity: initial.favorites.has(product.id) ? 0 : 1 }]),
    deviceCart,
    copy: (product: CartProduct) => {
      if (lines[product.id] !== undefined) return;
      const quantity = deviceCart.quantities[product.id];
      if (quantity) void change([{ kind: "cart", product, quantity }]);
    },
  };
}

export type Shopping = ReturnType<typeof useShopping>;
