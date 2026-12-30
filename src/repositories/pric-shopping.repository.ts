import { z } from "zod";
import type { CartProduct } from "../domain/cart";
import { PRODUCT_CATEGORIES } from "../domain/product-browser";
import { listRecords, saveRecord } from "./soma-pric.repository";

export type ShoppingKind = "favorite" | "cart";
export type ShoppingChange = { kind: ShoppingKind; product: CartProduct; quantity: number };
export type ShoppingData = {
  items: Map<string, ShoppingChange>;
  revisions: Map<string, number>;
};

const productSchema = z.object({
  id: z.string().min(1).max(2048),
  productName: z.string().min(1).max(1024),
  storeLabel: z.string().min(1).max(512),
  sourceProductCode: z.string().max(512),
  category: z.enum(PRODUCT_CATEGORIES),
  priceSource: z.enum(["official-channel", "receipt-observation", "public-price"]),
  priceKrw: z.number().int().nonnegative().safe(),
  priceObservedAt: z.string().min(1).max(100),
});
const selectionSchema = z.object({
  version: z.literal(1),
  product: productSchema,
  quantity: z.number().int().positive().safe(),
});

const prefix = "item-v1:";
export function emptyShopping(): ShoppingData {
  return { items: new Map(), revisions: new Map() };
}

// A local product key may include Korean names and exceed the record API limit.
// Preserve it in the body. This compact key never stands for a catalog UUID.
async function keyFor(id: string) {
  const bytes = new TextEncoder().encode(id);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return prefix + Array.from(new Uint8Array(hash), value => value.toString(16).padStart(2, "0")).join("");
}

export async function loadShopping(nonce: string, signal: AbortSignal): Promise<ShoppingData> {
  const state = emptyShopping();
  await Promise.all((["cart", "favorite"] as const).map(async kind => {
    const rows = await listRecords(nonce, kind, signal);
    for (const row of rows) {
      if (!row.key.startsWith(prefix)) continue;
      state.revisions.set(kind + ":" + row.key, row.revision);
      if (row.deleted) continue;
      const { quantity, product } = selectionSchema.parse(row.body);
      if (row.key !== await keyFor(product.id) || (kind === "favorite" && quantity !== 1)) {
        throw new Error("목록 식별자를 확인할 수 없습니다.");
      }
      state.items.set(kind + ":" + product.id, { kind, quantity, product });
    }
  }));
  return state;
}

export async function saveSelection(nonce: string, previous: ShoppingData, change: ShoppingChange) {
  const { kind, product, quantity } = change;
  const key = await keyFor(product.id);
  const localKey = kind + ":" + product.id;
  const revisionKey = kind + ":" + key;
  const base = previous.revisions.get(revisionKey) ?? 0;
  if (kind === "favorite" && quantity > 1) throw new Error("잘못된 관심 상품 수량입니다.");
  // Only public product fields are allowed. Never copy an image URL, a receipt
  // body, a login, or an operator's session into this user's record.
  const body = quantity === 0 ? null : selectionSchema.parse({ version: 1, product, quantity });
  const result = await saveRecord(nonce, kind, key, base, body);
  const items = new Map(previous.items);
  const revisions = new Map(previous.revisions);
  revisions.set(revisionKey, result.revision);
  if (body) items.set(localKey, { kind, quantity, product: body.product });
  else items.delete(localKey);
  return { items, revisions };
}

// PriceTrace's original guest cart contains quantities only. Keep a small cache
// of selected public offers so a new listing can still render after a restart.
const guestKey = "pric-guest-cart-products-v1";
export function guestProducts(): CartProduct[] {
  try {
    return z.array(productSchema).parse(JSON.parse(localStorage.getItem(guestKey) ?? "[]"));
  } catch {
    return [];
  }
}
export function persistGuestProducts(products: CartProduct[]) {
  if (!products.length) localStorage.removeItem(guestKey);
  else localStorage.setItem(guestKey, JSON.stringify(z.array(productSchema).parse(products)));
}
