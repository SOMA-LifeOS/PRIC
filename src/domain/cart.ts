import type { PublicOfficialChannelListing } from "./public-official-channel-catalog";
import type { ProductCategory, ProductGroup } from "./product-browser";

export type CartProduct = {
  id: string;
  productName: string;
  sourceProductCode: string;
  storeLabel: string;
  category: ProductCategory;
  priceKrw: number;
  priceObservedAt: string;
  priceSource: "receipt-observation" | "public-price" | "official-channel";
  imageUrl?: string;
};

export const cartPriceLabels: Record<CartProduct["priceSource"], string> = {
  "receipt-observation": "최근 관측가",
  "public-price": "공개 가격 관측",
  "official-channel": "공식 표시가",
};

// Date-only receipt observations already identify a calendar day. Only project
// instants that declare their offset, so device timezone never changes the day.
const seoulDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" });

export function priceObservationDate(value: string): string | null {
  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const parsedDay = new Date(day);
  if (!Number.isFinite(parsedDay.getTime()) || !parsedDay.toISOString().startsWith(day)) return null;
  if (value === day) return day;
  if (!/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? seoulDay.format(date) : null;
}

export function priceObservationLabel(value: string) {
  const day = priceObservationDate(value);
  return day ? day + " 관측" : "관측일 미확인";
}

export type CartSummary = {
  items: CartProduct[];
  quantities: Record<string, number>;
  totalQuantity: number;
};

export function normalizeCartQuantity(quantity: number): number | null {
  if (!Number.isFinite(quantity)) return null;
  const normalized = Math.trunc(quantity);
  return normalized > 0 ? normalized : null;
}

export function summarizeCart(
  products: readonly CartProduct[],
  lines: Readonly<Record<string, number>>,
): CartSummary {
  const quantities: Record<string, number> = {};
  const items = products.filter((product) => {
    const quantity = normalizeCartQuantity(lines[product.id]);
    if (quantity === null) return false;
    quantities[product.id] = quantity;
    return true;
  });
  return {
    items,
    quantities,
    totalQuantity: items.reduce((sum, product) => sum + quantities[product.id], 0),
  };
}

export function cartProductFromGroup(group: ProductGroup): CartProduct {
  return {
    id: group.id,
    productName: group.productName,
    sourceProductCode: group.sourceProductCode,
    storeLabel: group.latest.storeLabel,
    category: group.category,
    priceKrw: group.latestPriceKrw,
    priceObservedAt: group.latest.observedAt,
    priceSource: group.latest.catalogNamespace === "public-price" ? "public-price" : "receipt-observation",
    imageUrl: group.officialProduct?.imageUrl,
  };
}

export function cartProductFromOfficialListing(listing: PublicOfficialChannelListing): CartProduct {
  return {
    id: `official:${listing.id}`,
    productName: listing.sourceNameRaw,
    sourceProductCode: listing.sourceProductCode,
    storeLabel: "PX 공식 판매채널",
    category: listing.category,
    priceKrw: listing.officialPrice.amountKrw,
    priceObservedAt: listing.officialPrice.observedAt,
    priceSource: "official-channel",
    imageUrl: listing.image?.url,
  };
}
