import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endpoint, login, logout } from "../features/soma/native";
import { listRecords, readCatalog, saveRecord } from "./soma-pric.repository";
import { offerProduct, readExactProduct, searchOffers } from "./soma-catalog.repository";

const fetchMock = vi.fn<typeof fetch>();
const account = "profile-A";
const loginData = { account, token: "a".repeat(64), expires: "2100-01-01T00:00:00Z" };
const reply = (data: object) => new Response(JSON.stringify(data));
const signal = new AbortController().signal;
const offer = {
  sourceProductId: "korean-military-px:welfare.mil.kr:shop:p_code:992211",
  name: "검증용 우유", brand: null, packageLabel: "100 mL", sourceLabel: "PRIC · 국군복지단 PX",
  priceKrw: 1230, observedAt: "2026-07-30T13:19:20.794Z",
};
const row = { key: "example", eventTime: null, body: { item: "a" }, revision: 2, deleted: false };

describe("PRIC catalog and selected records", () => {
  let nonce: string;
  beforeEach(async () => {
    vi.stubGlobal("fetch", fetchMock.mockReset().mockResolvedValueOnce(reply(loginData)));
    nonce = (await login("sample", "synthetic")).nonce;
    fetchMock.mockClear();
  });
  afterEach(async () => {
    fetchMock.mockResolvedValue(reply({}));
    await logout().catch(() => {});
    vi.unstubAllGlobals();
  });

  it("keeps catalog queries anonymous even after login", async () => {
    fetchMock.mockResolvedValueOnce(reply({ offers: [offer] }));
    const [result] = await searchOffers("우유", signal);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(endpoint + "catalog/offers");
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(init).toMatchObject({ credentials: "omit", redirect: "error", referrerPolicy: "no-referrer" });
    expect(JSON.parse(String(init?.body))).toEqual({ p_query: "우유", p_limit: 10 });
    expect(offerProduct(result)).toMatchObject({
      id: "official:" + offer.sourceProductId, category: "미분류", priceSource: "official-channel", priceKrw: 1230,
    });
    expect(offerProduct({ ...result, priceKrw: null })).toBeNull();
  });

  it("rejects a wrong UUID, duplicate channel rows and fractional KRW", async () => {
    const id = "10000000-0000-4000-8000-000000000001";
    const product = { id, name: "다른 규격" };
    fetchMock.mockResolvedValueOnce(reply({ schemaVersion: "product-read.v1", namespace: "pricetrace",
      products: [{ catalogProduct: product, standardProduct: product }] }));
    await expect(readExactProduct("10000000-0000-4000-8000-000000000002", signal)).rejects.toThrow("불일치");
    fetchMock.mockResolvedValueOnce(reply({ offers: [offer, offer] }));
    await expect(searchOffers("상품", signal)).rejects.toThrow();
    fetchMock.mockResolvedValueOnce(reply({ offers: [{ ...offer, priceKrw: 1.1 }] }));
    await expect(searchOffers("상품", signal)).rejects.toThrow();
  });

  it("aborts before sending a closed screen query", async () => {
    await expect(readCatalog("offers", {}, AbortSignal.abort())).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("uses the last key cursor and reads tombstones to prevent resurrection", async () => {
    const page = Array.from({ length: 50 }, (_, i) => ({ ...row, key: "product:" + i }));
    fetchMock.mockResolvedValueOnce(reply({ account, records: page }))
      .mockResolvedValueOnce(reply({ account, records: [{ ...row, deleted: true, body: {} }] }));
    const rows = await listRecords(nonce, "cart");
    expect(rows).toHaveLength(51);
    expect(rows.at(-1)).toMatchObject({ deleted: true, revision: 2 });
    expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body))).toMatchObject({ after: "product:49", kind: "cart" });
  });

  it("detects repeated cursors instead of blending snapshots", async () => {
    fetchMock.mockResolvedValueOnce(reply({ account, records: [row, row] }));
    await expect(listRecords(nonce, "favorite")).rejects.toMatchObject({ status: 409 });
  });

  it("sends explicit consent, revision, and an empty body for deletes", async () => {
    fetchMock.mockResolvedValueOnce(reply({ account, revision: 4, unchanged: false }));
    await saveRecord(nonce, "cart", "item:sample", 3, null);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(endpoint + "records/save");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      consent: "pric-private-v1", kind: "cart", key: "item:sample", base: 3, body: {}, deleted: true, eventTime: null,
    });
    await expect(saveRecord(nonce, "observation", "example", 0, { text: "한".repeat(35000) })).rejects.toMatchObject({ status: 413 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
