import { z } from "zod";
import type { CartProduct } from "../domain/cart";
import { RestaurantDetailV1Schema, RestaurantDirectoryV1Schema } from "../domain/restaurant-menu";
import { readCatalog } from "./soma-pric.repository";

const offerSchema = z.object({
  sourceProductId: z.string().regex(/^korean-military-px:welfare\.mil\.kr:shop:p_code:[\w.-]+$/),
  name: z.string().trim().min(1), brand: z.string().nullish(),
  packageLabel: z.string().nullish(),
  sourceLabel: z.literal("PRIC · 국군복지단 PX"),
  priceKrw: z.number().int().safe().nonnegative().nullable(),
  observedAt: z.string().datetime({ offset: true }),
});
export type PxOffer = z.infer<typeof offerSchema>;

export async function searchOffers(query: string, signal: AbortSignal) {
  const data = await readCatalog("offers", { p_query: query, p_limit: 10 }, signal);
  const { offers } = z.object({ offers: z.array(offerSchema).max(10) }).parse(data);
  const seen = new Set<string>();
  for (const offer of offers) {
    if (seen.has(offer.sourceProductId)) throw new Error("상품 가격을 다시 확인하세요.");
    seen.add(offer.sourceProductId);
  }
  return offers;
}

export function offerProduct(offer: PxOffer): CartProduct | null {
  if (offer.priceKrw == null) return null;
  return {
    id: "official:" + offer.sourceProductId,
    sourceProductCode: offer.sourceProductId.split(":").at(-1)!,
    storeLabel: offer.sourceLabel, productName: offer.name, category: "미분류",
    priceSource: "official-channel", priceKrw: offer.priceKrw, priceObservedAt: offer.observedAt,
  };
}

const productSchema = z.object({
  schemaVersion: z.literal("product-read.v1"), namespace: z.literal("pricetrace"),
  products: z.array(z.object({
    standardProduct: z.object({ id: z.string().uuid(), name: z.string().min(1), brand: z.string().nullish() }),
    catalogProduct: z.object({
      id: z.string().uuid(), name: z.string().min(1), specificationText: z.string().nullish(),
      contentAmount: z.number().positive().nullish(), contentUnit: z.string().nullish(),
      packageCount: z.number().int().positive().nullish(),
    }),
  })).max(1),
});

export async function readExactProduct(id: string, signal: AbortSignal) {
  const data = await readCatalog("products", { p_catalog_product_id: id, p_query: null, p_limit: 1 }, signal);
  const [product] = productSchema.parse(data).products;
  if (!product) return null;
  if (product.catalogProduct.id.toLowerCase() !== id.toLowerCase()) throw new Error("상품 규격 불일치");
  return product;
}

export class PublicRestaurantCatalog {
  async readDirectory() {
    const data = await readCatalog("restaurants", { p_query: null, p_limit: 100 });
    return RestaurantDirectoryV1Schema.parse(data);
  }

  async readDetail(restaurantId: string) {
    const data = await readCatalog("restaurant", { p_restaurant_id: restaurantId });
    const detail = RestaurantDetailV1Schema.parse(data);
    if (detail.restaurant.id.toLowerCase() !== restaurantId.toLowerCase()) throw new Error("음식점 불일치");
    return detail;
  }
}
