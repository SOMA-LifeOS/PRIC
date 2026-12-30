import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { resolve, sep } from "node:path";
import { readFileSync } from "node:fs";

// Exercise the actual static export without a network server. Mock every
// request, including unexpected hosts, before starting the application.
const base = "http://127.0.0.1:3149";
const project = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "PRIC";
const mount = process.env.CAPACITOR_BUILD === "true" ? "/" : "/" + project + "/";
const entry = base + mount;
const output = resolve("out");
const service = "https://cpdcoomwikycgksnwwdo.supabase.co/functions/v1/soma-pric/v1/";
const offer = {
  sourceProductId: "korean-military-px:welfare.mil.kr:shop:p_code:321010",
  name: "검증용 고소한 우유", brand: null, packageLabel: "200 mL × 2",
  sourceLabel: "PRIC · 국군복지단 PX", priceKrw: 1870, observedAt: "2026-07-29T15:05:20.794Z",
};
const id = "00000000-0000-4000-8000-000000000012";
type Row = { key: string; body: Record<string, unknown>; revision: number; deleted: boolean; eventTime: string | null };

async function setup(page: Page) {
  const errors: string[] = [];
  const requests: string[] = [];
  const records = new Map<string, Row>();
  const state = { conflict: false, offline: false, logoutUnavailable: false };
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith(entry)) {
      const path = new URL(url).pathname.slice(mount.length) || "index.html";
      const file = resolve(output, decodeURIComponent(path));
      if (!file.startsWith(output + sep)) return route.abort();
      return route.fulfill({ path: file });
    }
    if (!url.startsWith(service)) return route.abort();
    const action = url.slice(service.length);
    const headers = await request.allHeaders();
    const cors = {
      "Access-Control-Allow-Origin": base,
      "Access-Control-Allow-Headers": "authorization,content-type",
      "Access-Control-Allow-Methods": "OPTIONS, POST",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const args = request.postDataJSON();
    requests.push(action);
    const respond = (json: object, status = 200) => route.fulfill({ json, status, headers: cors });
    if (action.startsWith("catalog/")) {
      if (headers.authorization || headers.cookie || args.installation || args.account) errors.push("nonpublic catalog request");
      if (action === "catalog/offers" && !state.offline) {
        return respond({ offers: args.p_query === "우유" ? [offer] : [] });
      }
      if (action === "catalog/products" && args.p_catalog_product_id === id) {
        return respond({ schemaVersion: "product-read.v1", namespace: "pricetrace", products: [{
          standardProduct: { id, name: "공개 표준 상품" }, catalogProduct: { id, name: "500 mL" },
        }] });
      }
      return respond({ error: "catalog_unavailable" }, 503);
    }
    if (action === "accounts/options") return respond({ email: false, invite: true });
    if (action === "sessions") {
      const character = args.login === "first" ? "a" : "b";
      return respond({ account: character, email: null, emailVerified: true,
        token: character.repeat(64), expires: "2100-01-01T00:00:00Z" });
    }
    const account = headers.authorization?.replace("Bearer ", "")[0];
    if (!account || !args.installation) return respond({ error: "expired" }, 401);
    if (action === "sessions/end" && state.logoutUnavailable) return respond({ error: "unavailable" }, 503);
    if (action === "sessions/end" || action === "me") return respond({ account });
    const prefix = account + "/" + args.kind + "/";
    if (action === "records/list") {
      return respond({ account, records: [...records].filter(([name]) => name.startsWith(prefix)).map(([, row]) => row) });
    }
    if (action === "records/save") {
      const key = prefix + args.key;
      const existing = records.get(key);
      if (args.consent !== "pric-private-v1") errors.push("missing consent");
      if (state.conflict || args.base !== (existing?.revision ?? 0)) {
        return respond({ error: "conflict" }, 409);
      }
      const revision = args.base + 1;
      records.set(key, { key: args.key, body: args.body, deleted: args.deleted, revision, eventTime: args.eventTime });
      return respond({ account, revision, unchanged: false });
    }
    return respond({ error: "unexpected" }, 404);
  });
  return { errors, requests, records, state };
}

async function snapshot(page: Page, info: TestInfo, label: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: info.outputPath(label + ".png"), animations: "disabled", scale: "css" });
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(widths[0]).toBeLessThanOrEqual(widths[1] + 1);
}

async function login(page: Page, name = "first") {
  await page.locator("header").getByRole("button", { name: "SOMA 로그인" }).first().click();
  const dialog = page.getByRole("dialog", { name: "SOMA 로그인" });
  await dialog.getByLabel("이메일 또는 아이디").fill(name);
  await dialog.locator('input[name="password"]').fill("synthetic-long-password");
  await dialog.getByRole("button", { name: "로그인", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator("header").getByRole("button", { name: "SOMA 계정 관리" }).first()).toBeVisible();
  await expect(page.getByText("SOMA에 저장된 목록을 불러오는 중…")).toHaveCount(0);
}

async function logout(page: Page) {
  await page.locator("header").getByRole("button", { name: "SOMA 계정 관리" }).first().click();
  await page.getByRole("button", { name: "이 기기에서 로그아웃" }).click();
  await expect(page.locator("header").getByRole("button", { name: "SOMA 로그인" }).first()).toBeVisible();
}

async function findOffer(page: Page) {
  await page.getByRole("searchbox", { name: "상품 검색" }).fill("우유");
  const region = page.getByRole("region", { name: offer.sourceLabel });
  await expect(region.getByText(offer.name)).toBeVisible();
  await expect(region.getByText("1,870원")).toBeVisible();
  await expect(region.getByText(/2026.*7.*30.*관측/)).toBeVisible();
  return region;
}

test("public price, SOMA login, restoration, conflict and logout isolation", async ({ page }, info) => {
  const { errors, state, records, requests } = await setup(page);
  await page.goto(entry + "?view=products");
  await expect(page.getByRole("heading", { name: "상품 목록", exact: true })).toBeVisible();
  const button = page.locator("header").getByRole("button", { name: "SOMA 로그인" }).first();
  await button.click();
  const dialog = page.getByRole("dialog", { name: "SOMA 로그인" });
  await expect(dialog.getByRole("heading", { name: "SOMA 로그인" })).toBeVisible();
  await snapshot(page, info, "login");
  await page.keyboard.press("Escape");
  await expect(button).toBeFocused();
  await findOffer(page);
  await snapshot(page, info, "offer");
  await login(page);
  const price = await findOffer(page);
  await price.getByRole("button", { name: /관심 상품에 저장/ }).click();
  await expect(price.getByRole("button", { name: /관심 상품에서 삭제/ })).toBeEnabled();
  await price.getByRole("button", { name: /장바구니에 담기/ }).click();
  await expect(page.getByRole("dialog")).toContainText("2026-07-30 관측");
  await page.getByRole("button", { name: "장바구니 담기 창 닫기" }).click();
  expect(requests.filter(route => route === "records/save")).toHaveLength(1);
  await price.getByRole("button", { name: /장바구니에 담기/ }).click();
  await page.getByLabel("추가할 수량").fill("2");
  await page.getByRole("dialog").getByRole("button", { name: "장바구니에 담기" }).click();
  await page.getByRole("button", { name: "장바구니 바로가기" }).click();
  const quantity = page.getByRole("spinbutton", { name: offer.name + " 수량" });
  await expect(quantity).toHaveValue("2");
  await expect(page.locator('time[datetime="2026-07-30"]').first()).toBeVisible();
  await expect(page.getByRole("region", { name: "관심 상품", exact: true })).toContainText("2026-07-30 관측");
  await expect(page.getByText(/현재 판매가는 달라질 수 있습니다/)).toBeVisible();
  await snapshot(page, info, "cart");
  await page.locator("header").getByRole("button", { name: "SOMA 계정 관리" }).first().click();
  await expect(page.getByText("PRIC에 저장한 목록", { exact: true })).toBeVisible();
  await snapshot(page, info, "account");
  await page.getByRole("button", { name: "관심 상품·장바구니 보기" }).click();
  state.conflict = true;
  await page.getByRole("button", { name: /수량 늘리기/ }).click();
  await expect(page.getByRole("alert").filter({ hasText: "충돌" })).toBeVisible();
  await expect(quantity).toHaveValue("2");
  expect(requests.filter(route => route === "records/save")).toHaveLength(3);
  await snapshot(page, info, "conflict");
  state.conflict = false;
  await page.getByRole("button", { name: "계정 목록 다시 확인" }).click();
  await expect(quantity).toBeEnabled();
  await logout(page);
  const loggedOut = page.getByRole("status").filter({ hasText: "이 기기에서 로그아웃했습니다." });
  await expect(loggedOut).toBeVisible();
  const message = await loggedOut.locator("span").boundingBox();
  const dismiss = loggedOut.getByRole("button", { name: "닫기" });
  const target = await dismiss.boundingBox();
  expect(target!.width).toBeGreaterThanOrEqual(44);
  expect(target!.height).toBeGreaterThanOrEqual(44);
  expect(target!.x - message!.x - message!.width).toBeGreaterThanOrEqual(15);
  const successColor = await loggedOut.evaluate(node => getComputedStyle(node).color);
  await snapshot(page, info, "logout");
  await dismiss.click();
  await expect(loggedOut).toHaveCount(0);
  await expect(page.getByText(offer.name)).toHaveCount(0);
  await login(page, "second");
  await expect(page.getByText(offer.name)).toHaveCount(0);
  state.logoutUnavailable = true;
  await logout(page);
  const warning = page.getByRole("alert").filter({ hasText: "서버에서 로그아웃 여부를 확인하지 못했습니다." });
  await expect(warning).toBeVisible();
  expect(await warning.evaluate(node => getComputedStyle(node).color)).not.toBe(successColor);
  state.logoutUnavailable = false;
  await login(page);
  await expect(warning).toHaveCount(0);
  await expect(quantity).toHaveValue("2");
  await expect(page.getByRole("button", { name: /관심 상품에서 삭제/ })).toBeVisible();
  expect(records.size).toBe(2);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(offer.name);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain("a".repeat(64));
  expect(errors).toEqual([]);
});

test("guest cart stays on device until the signed-in owner explicitly copies it", async ({ page }) => {
  const { errors, records } = await setup(page);
  await page.goto(entry + "?view=products");
  const panel = await findOffer(page);
  await panel.getByRole("button", { name: /장바구니에 담기/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "장바구니에 담기" }).click();
  await page.getByRole("button", { name: "장바구니 바로가기" }).click();
  const quantity = page.getByRole("spinbutton", { name: offer.name + " 수량" });
  await quantity.fill("2.5");
  await expect(quantity).toHaveValue("2");
  await page.reload();
  await expect(quantity).toHaveValue("2");
  await expect(page.getByText(offer.name, { exact: true })).toBeVisible();
  await login(page);
  await expect(page.getByText(offer.name, { exact: true })).toHaveCount(0);
  expect(records.size).toBe(0);
  await page.getByRole("button", { name: "SOMA 계정 관리" }).click();
  await page.getByText("기기 장바구니에서 선택해 복사").click();
  await page.getByRole("button", { name: "계정에 복사" }).click();
  await expect(page.getByRole("button", { name: "담김" })).toBeDisabled();
  await page.getByRole("button", { name: "관심 상품·장바구니 보기" }).click();
  await expect(page.getByText(offer.name, { exact: true })).toBeVisible();
  await expect(quantity).toHaveValue("2");
  expect(records.size).toBe(1);
  await logout(page);
  await expect(page.getByText(offer.name, { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test("reviewed private observation preserves the imported source and is never published", async ({ page }) => {
  const { errors, records } = await setup(page);
  await page.goto(entry + "?view=information-inbox");
  await login(page);
  const fixture = JSON.parse(readFileSync("contracts/information-record.v1.cases.json", "utf8")).accepted
    .find((item: { record: { owner_app: string } }) => item.record.owner_app === "pricetrace").record;
  const raw = JSON.stringify(fixture).replace('"nested":[', '"large":90071992547409931234567890,"nested":[');
  await page.locator('input[type="file"]').setInputFiles({ name: "sample.json", mimeType: "application/json", buffer: Buffer.from(raw) });
  await page.getByRole("checkbox", { name: /소유할 상품/ }).check();
  await page.getByRole("button", { name: "확인한 기록 가져오기" }).click();
  const savedEntry = page.getByRole("button", { name: new RegExp(fixture.record_type) });
  await savedEntry.click();
  expect([...records.values()][0]?.body.payloadText).toBe(raw);
  await page.getByLabel("검토 상태").selectOption("reviewed");
  await expect(savedEntry).toContainText("검토함");
  expect([...records.values()][0]?.body.payloadText).toBe(raw);
  expect([...records.values()][0]?.revision).toBe(2);
  await logout(page);
  await expect(savedEntry).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("LUCA links preserve exact IDs, protect private orders and refuse admin access", async ({ page }) => {
  const { errors, requests } = await setup(page);
  for (let visit = 0; visit < 2; visit++) {
    await page.goto(entry + "?view=products&catalogProductId=" + id);
    await expect(page.getByText("공개 표준 상품")).toBeVisible();
    await page.getByRole("button", { name: "목록으로" }).click();
    await expect(page).toHaveURL(entry + "?view=products");
  }
  for (const [view, key] of [["products", "storeProductId"], ["restaurants", "restaurantMenuId"], ["markets", "storeId"]]) {
    const url = entry + "?view=" + view + "&" + key + "=" + id;
    await page.goto(url);
    await expect(page.getByText(/기존 구매 기록의 소유자 권한/)).toBeVisible();
    await expect(page).toHaveURL(url);
  }
  expect(requests).not.toContain("records/save");
  await page.goto(entry + "?view=admin");
  await expect(page).toHaveURL(entry);
  await expect(page.getByRole("button", { name: "관리자" })).toHaveCount(0);
  await expect(page.getByText(/Supabase|서버 연결 설정/)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("invitation-only signup, guest dismissal and unavailable catalog fallback", async ({ page }) => {
  const { errors, state, requests } = await setup(page);
  await page.goto(entry + "?view=products");
  await page.getByRole("button", { name: "SOMA 로그인" }).click();
  const dialog = page.getByRole("dialog", { name: "SOMA 로그인" });
  await dialog.getByRole("button", { name: "계정 만들기" }).click();
  await expect(dialog.getByLabel("초대 코드", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "이메일로 가입" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "로그인 없이 둘러보기" }).click();
  state.offline = true;
  await page.getByRole("searchbox", { name: "상품 검색" }).fill("우유");
  await expect(page.getByText(/PX 공식 표시가를 새로 확인하지 못했습니다/)).toBeVisible();
  await expect(page.getByRole("article").first()).toBeVisible();
  state.offline = false;
  await page.getByRole("button", { name: "다시 조회", exact: true }).click();
  await expect(page.getByText(offer.name)).toBeVisible();
  expect(requests.some(action => action.startsWith("records/"))).toBe(false);
  expect(errors).toEqual([]);
});
