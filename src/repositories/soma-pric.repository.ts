import { z } from "zod";
import { endpoint, privateRequest, SomaError } from "../features/soma/native";

export type RecordKind = "favorite" | "cart" | "observation";
type CatalogRoute = "offers" | "products" | "restaurants" | "restaurant" | "menus" | "brands" | "care-places";

// Keep this transport separate. Public catalog queries must never carry an
// installation, session, owner, redirect credential or previous page's URL.
export async function readCatalog(route: CatalogRoute, args: object, signal?: AbortSignal): Promise<unknown> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.throwIfAborted();
  signal?.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, 10000);
  try {
    const response = await fetch(endpoint + "catalog/" + route, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args),
      cache: "no-store", credentials: "omit", redirect: "error", referrerPolicy: "no-referrer",
      signal: controller.signal,
    });
    if (!response.ok) throw new SomaError("unavailable", response.status);
    return await response.json();
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}

const keySchema = z.string().regex(/^[\w.:/-]{1,160}$/);
const revision = z.number().int().positive().safe();
const rowSchema = z.object({
  key: keySchema, revision, deleted: z.boolean(), eventTime: z.string().nullable(), body: z.record(z.unknown()),
});
const replySchema = z.object({ revision, unchanged: z.boolean() });
export type SomaRecord = z.infer<typeof rowSchema>;

export async function listRecords(nonce: string, kind: RecordKind, signal?: AbortSignal) {
  const limit = kind === "observation" ? 8 : 50;
  const result: SomaRecord[] = [];
  const seen = new Set<string>();
  let after: string | undefined;
  for (;;) {
    signal?.throwIfAborted();
    const page = await privateRequest(nonce, "records/list", { kind, limit, after }, signal);
    const { records } = z.object({ records: z.array(rowSchema).max(limit) }).parse(page);
    for (const row of records) {
      if (seen.has(row.key)) throw new SomaError("stale", 409);
      seen.add(row.key);
      result.push(row);
    }
    if (records.length < limit) return result;
    after = records[records.length - 1].key;
  }
}

export async function saveRecord(nonce: string, kind: RecordKind, key: string, base: number,
  body: object | null, eventTime: string | null = null) {
  keySchema.parse(key);
  if (!Number.isSafeInteger(base) || base < 0) throw new SomaError("invalid", 400);
  if (body && new TextEncoder().encode(JSON.stringify(body)).length > 100 * 1024) {
    throw new SomaError("too_large", 413);
  }
  const result = await privateRequest(nonce, "records/save", {
    kind, key, base, consent: "pric-private-v1", body: body ?? {}, deleted: body === null, eventTime,
  });
  return replySchema.parse(result);
}

export function recordError(error: unknown): string {
  if (error instanceof SomaError) {
    if (error.status === 409) return "다른 기록과 충돌해 변경을 보류했습니다. 계정에 저장된 내용을 다시 확인하세요.";
    if (error.status === 413) return "원문과 검토 정보를 합쳐 100 KiB 이하여야 저장할 수 있습니다.";
    if (error.status === 401) return "로그인이 만료됐습니다. 다시 로그인하세요.";
    if (error.status === 400) return "기록 형식이나 민감한 정보가 포함됐는지 확인하세요.";
  }
  return "저장 상태를 확인할 수 없습니다. 연결 후 다시 불러오세요.";
}
