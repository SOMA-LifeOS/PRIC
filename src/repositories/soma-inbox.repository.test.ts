import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { listRecords, saveRecord } from "./soma-pric.repository";
import { SomaInboxRepository } from "./soma-inbox.repository";

vi.mock("./soma-pric.repository", () => ({
  listRecords: vi.fn(), saveRecord: vi.fn(), recordError: () => "충돌 보류",
}));
const list = vi.mocked(listRecords);
const save = vi.mocked(saveRecord);
const cases = JSON.parse(readFileSync(new URL("../../contracts/information-record.v1.cases.json", import.meta.url), "utf8"));
const record = cases.accepted.find((entry: { record: { owner_app: string } }) => entry.record.owner_app === "pricetrace").record;
const payload = JSON.stringify({ ...record, occurred_at: "2026-11-06T14:30:00+09:00" })
  .replace('"nested":[', '"large":90071992547409931234567890,"nested":[');
const row = {
  key: "info-v1:" + record.record_id, eventTime: "2026-11-06T05:30:00.000Z", revision: 2, deleted: false,
  body: { version: 1, payloadText: payload, state: "pending", origin: "parse-review" },
};

describe("SOMA private observation inbox", () => {
  beforeEach(() => {
    list.mockReset().mockResolvedValue([]);
    save.mockReset().mockResolvedValue({ revision: 3, unchanged: false });
  });

  it("preserves raw numeric tokens and stores only a reviewed PRIC payload", async () => {
    const inbox = new SomaInboxRepository("N");
    expect(payload).toContain("90071992547409931234567890");
    await inbox.importText(payload);
    expect(save).toHaveBeenCalledWith("N", "observation", row.key, 0,
      { version: 1, payloadText: payload, state: "pending" }, row.eventTime);
    await expect(inbox.importText(JSON.stringify({ ...record, owner_app: "fitness" }))).rejects.toThrow();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("ignores duplicates and holds changed content with the same identity or occurrence", async () => {
    list.mockResolvedValueOnce([row]);
    const inbox = new SomaInboxRepository("N");
    expect(await inbox.importText("  " + payload + " ")).toEqual({ duplicate: true });
    await expect(inbox.importText(payload.replace("90071992547409931234567890", "90071992547409931234567891"))).rejects.toThrow("같은 ID");
    await expect(inbox.importText(payload.replace(record.record_id, "00000000-0000-4000-8000-000000000123"))).rejects.toThrow("같은 시각");
    expect(save).not.toHaveBeenCalled();
  });

  it("preserves provenance and the original text when changing only the review state", async () => {
    list.mockResolvedValueOnce([row]);
    const inbox = new SomaInboxRepository("N");
    const [entry] = await inbox.list();
    expect(entry.payload_text).toBe(payload);
    expect(entry.origin).toBe("parse-review");
    await inbox.setState(entry.record_id, "reviewed");
    expect(save).toHaveBeenCalledWith("N", "observation", row.key, 2,
      { ...row.body, state: "reviewed" }, row.eventTime);
    save.mockRejectedValueOnce(new Error("conflict"));
    await expect(inbox.setState(entry.record_id, "archived")).rejects.toThrow("충돌");
    expect(save.mock.calls[1][3]).toBe(3);
    expect(save).toHaveBeenCalledTimes(2);
  });

  it("leaves other observation types alone and blocks swapped source IDs", async () => {
    list.mockResolvedValueOnce([{ ...row, key: "other:example" }])
      .mockResolvedValueOnce([{ ...row, key: "info-v1:wrong" }]);
    const inbox = new SomaInboxRepository("N");
    expect(await inbox.list()).toEqual([]);
    await expect(inbox.list()).rejects.toThrow();
  });
});
