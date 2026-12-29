import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CartProduct } from "../domain/cart";
import { emptyShopping, loadShopping, saveSelection } from "./pric-shopping.repository";
import { listRecords, saveRecord } from "./soma-pric.repository";

vi.mock("./soma-pric.repository", () => ({ listRecords: vi.fn(), saveRecord: vi.fn() }));
const product: CartProduct = {
  id: "가게:품목 12:" + "우유".repeat(150), productName: "테스트 우유", priceKrw: 1500,
  priceSource: "receipt-observation", priceObservedAt: "2026-11-11", storeLabel: "예제",
  sourceProductCode: "12", category: "음료", imageUrl: "https://example.invalid/image",
};
const change = { kind: "cart" as const, product, quantity: 2 };
const signal = new AbortController().signal;
const save = vi.mocked(saveRecord);
const list = vi.mocked(listRecords);

describe("account shopping selections", () => {
  beforeEach(() => {
    save.mockReset().mockResolvedValue({ revision: 4, unchanged: false });
    list.mockReset().mockResolvedValue([]);
  });

  it("round-trips a Korean source key for a single account without leaking an image URL", async () => {
    await saveSelection("first", emptyShopping(), change);
    const [owner, kind, key, base, saved] = save.mock.calls[0];
    expect({ owner, kind, base }).toEqual({ owner: "first", kind: "cart", base: 0 });
    expect(key).toMatch(/^item-v1:[a-f0-9]{64}$/);
    expect(saved).toMatchObject({ version: 1, quantity: 2, product: { id: product.id } });
    expect(JSON.stringify(saved)).not.toContain("imageUrl");
    list.mockResolvedValueOnce([{ key, revision: 4, deleted: false, eventTime: null, body: { ...saved } }]);
    const restored = await loadShopping("first", signal);
    expect(restored.items.size).toBe(1);
    expect(restored.items.get("cart:" + product.id)?.quantity).toBe(2);
    expect((await loadShopping("second", signal)).items.size).toBe(0);
    const next = await saveSelection("first", restored, { ...change, quantity: 3 });
    expect(save.mock.calls[1][3]).toBe(4);
    expect(next.items.get("cart:" + product.id)?.quantity).toBe(3);
  });

  it("preserves the last revision through a delete and keeps favorites separate", async () => {
    const current = await saveSelection("first", emptyShopping(), change);
    const key = save.mock.calls[0][2];
    await saveSelection("first", current, { ...change, quantity: 0 });
    expect(save).toHaveBeenLastCalledWith("first", "cart", key, 4, null);
    list.mockResolvedValueOnce([{ key, revision: 7, deleted: true, eventTime: null, body: {} }]);
    const restored = await loadShopping("first", signal);
    expect(restored.items.size).toBe(0);
    const added = await saveSelection("first", restored, change);
    expect(save.mock.calls[2][3]).toBe(7);
    const both = await saveSelection("first", added, { ...change, kind: "favorite", quantity: 1 });
    expect(save.mock.calls[3][3]).toBe(0);
    expect(both.items.size).toBe(2);
  });

  it("holds a rejected write with the previous snapshot and no retry", async () => {
    const original = await saveSelection("first", emptyShopping(), change);
    save.mockRejectedValueOnce({ status: 409 });
    await expect(saveSelection("first", original, { ...change, quantity: 5 })).rejects.toMatchObject({ status: 409 });
    expect(original.items.get("cart:" + product.id)?.quantity).toBe(2);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("rejects a substituted body and invalid quantities", async () => {
    list.mockResolvedValueOnce([{ key: "item-v1:wrong", revision: 1, deleted: false, eventTime: null,
      body: { version: 1, quantity: 1, product } }]);
    await expect(loadShopping("first", signal)).rejects.toThrow("식별자");
    await expect(saveSelection("first", emptyShopping(), { ...change, quantity: 1.5 })).rejects.toThrow();
    expect(save).not.toHaveBeenCalled();
  });
});
