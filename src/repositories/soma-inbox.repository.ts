import { z } from "zod";
import { canonicalInformationJson, parseInformationRecordText, type InformationInboxState } from "../domain/information-record";
import { listRecords, recordError, saveRecord } from "./soma-pric.repository";

const prefix = "info-v1:";
const bodySchema = z.object({
  version: z.literal(1),
  payloadText: z.string().min(1),
  state: z.enum(["pending", "reviewed", "archived"]),
  origin: z.literal("parse-review").optional(),
}).strict();

export type SomaInboxEntry = {
  record_id: string;
  payload_text: string;
  state: InformationInboxState;
  origin?: "parse-review";
  record: ReturnType<typeof parseInformationRecordText>;
};

type Stored = { entry: SomaInboxEntry; revision: number; eventTime: string | null };

// Both inputs have passed parseInformationRecordText. Tag all numeric tokens
// and strings before sorting keys so 1.0, 1e0, 1 and "1" stay distinguishable.
function identity(text: string) {
  const preserved = text.replace(/"(?:[^"\\]|\\.)*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g,
    token => JSON.stringify(token.startsWith('"') ? "s" + JSON.parse(token) : "n" + token));
  return canonicalInformationJson(JSON.parse(preserved));
}

export class SomaInboxRepository {
  private rows?: Map<string, Stored>;
  private requestId = 0;
  constructor(private readonly nonce: string) {}

  async list(offset = 0): Promise<SomaInboxEntry[]> {
    if (!this.rows || !offset) {
      const request = ++this.requestId;
      const entries = new Map<string, Stored>();
      try {
        for (const row of await listRecords(this.nonce, "observation")) {
          if (row.deleted || !row.key.startsWith(prefix)) continue;
          const body = bodySchema.parse(row.body);
          const record = parseInformationRecordText(body.payloadText, "pricetrace");
          if (prefix + record.record_id !== row.key) throw new Error("원본 기록 식별자가 다릅니다.");
          const entry: SomaInboxEntry = {
            record_id: record.record_id, state: body.state, origin: body.origin, payload_text: body.payloadText, record,
          };
          entries.set(record.record_id, { entry, revision: row.revision, eventTime: row.eventTime });
        }
      } catch (failure) {
        throw new Error(recordError(failure));
      }
      if (request !== this.requestId) throw new Error("더 최근의 목록을 확인하고 있습니다.");
      this.rows = entries;
    }
    return [...this.rows.values()].map(row => row.entry)
      .sort((a, b) => Date.parse(b.record.captured_at) - Date.parse(a.record.captured_at))
      .slice(offset, offset + 50);
  }

  async importText(text: string) {
    const record = parseInformationRecordText(text, "pricetrace");
    const id = record.record_id;
    const eventTime = record.occurred_at ? new Date(record.occurred_at).toISOString() : null;
    if (!this.rows) await this.list();
    const existing = this.rows?.get(id);
    if (existing) {
      if (identity(existing.entry.payload_text) === identity(text)) return { duplicate: true };
      throw new Error("같은 ID에 다른 내용이 있어 저장을 보류했습니다. 기존 원문을 확인하세요.");
    }
    if (eventTime && [...(this.rows?.values() ?? [])].some(row =>
      row.eventTime && Date.parse(row.eventTime) === Date.parse(eventTime))) {
      throw new Error("같은 시각에 다른 기록이 있어 저장을 보류했습니다. 기존 원문을 확인하세요.");
    }
    const body = { version: 1, payloadText: text, state: "pending" } as const;
    try {
      const { unchanged, revision } = await saveRecord(this.nonce, "observation", prefix + id, 0, body, eventTime);
      this.rows?.set(id, { entry: { record, record_id: id, state: body.state, payload_text: text }, revision, eventTime });
      return { duplicate: unchanged };
    } catch (failure) {
      throw new Error(recordError(failure));
    }
  }

  async setState(id: string, state: InformationInboxState) {
    const stored = this.rows?.get(id);
    if (!stored) throw new Error("기록을 먼저 다시 불러오세요.");
    const { entry, revision, eventTime } = stored;
    const body = { version: 1, payloadText: entry.payload_text, state, origin: entry.origin };
    try {
      const receipt = await saveRecord(this.nonce, "observation", prefix + id, revision, body, eventTime);
      this.rows?.set(id, { entry: { ...entry, state }, revision: receipt.revision, eventTime });
    } catch (failure) {
      throw new Error(recordError(failure));
    }
  }
}
