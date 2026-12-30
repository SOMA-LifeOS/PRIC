import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "./native";

const member = { account: "sample-owner", token: "1".repeat(64), expires: "2100-01-01T00:00:00Z" };
const request = vi.fn<typeof fetch>();
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

describe("SOMA sessions", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", request.mockReset());
    request.mockResolvedValueOnce(reply(member));
  });
  afterEach(async () => {
    request.mockResolvedValue(reply({}));
    await api.logout().catch(() => {});
    vi.unstubAllGlobals();
  });

  it("shares an in-memory installation only with the fixed account endpoint", async () => {
    const session = await api.login("example", "synthetic");
    request.mockResolvedValueOnce(reply({ account: member.account, records: [] }));
    await api.privateRequest(session.nonce, "records/list", { kind: "cart" });
    const [[loginUrl, login], [listUrl, list]] = request.mock.calls;
    expect(loginUrl).toBe(api.endpoint + "sessions");
    expect(listUrl).toBe(api.endpoint + "records/list");
    expect(JSON.parse(String(list?.body)).installation).toBe(JSON.parse(String(login?.body)).installation);
    expect(login?.headers).not.toHaveProperty("Authorization");
    expect(list?.headers).toHaveProperty("Authorization", "Bearer " + member.token);
    expect(list).toMatchObject({ credentials: "omit", cache: "no-store", redirect: "error" });
    expect(JSON.stringify(session)).not.toContain(member.token);
  });

  it.each([{}, { account: "someone-else" }])("rejects an unbound record response and clears the account", async payload => {
    const session = await api.login("example", "synthetic");
    request.mockResolvedValueOnce(reply(payload));
    await expect(api.privateRequest(session.nonce, "records/list", {})).rejects.toMatchObject({ status: 401 });
    expect(api.profile()).toBeNull();
  });

  it("ignores late results and blocks old writes after relogin", async () => {
    const old = await api.login("example", "synthetic");
    let complete!: (response: Response) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { complete = resolve; }));
    const pending = api.privateRequest(old.nonce, "records/list", {});
    request.mockResolvedValueOnce(reply({})).mockResolvedValueOnce(reply({ ...member, account: "second" }));
    await api.logout();
    await api.login("another", "synthetic");
    complete(reply({ account: old.account, records: [] }));
    await expect(pending).rejects.toMatchObject({ status: 401 });
    expect(() => api.privateRequest(old.nonce, "records/save", {})).toThrow(api.SomaError);
    expect(api.profile()?.account).toBe("second");
    expect(request).toHaveBeenCalledTimes(4);
  });

  it("keeps the session on a version conflict but expires it on unauthorized", async () => {
    const session = await api.login("example", "synthetic");
    request.mockResolvedValueOnce(reply({ error: "conflict" }, 409)).mockResolvedValueOnce(reply({}, 401));
    await expect(api.privateRequest(session.nonce, "records/save", {})).rejects.toMatchObject({ status: 409 });
    expect(api.profile()).toBe(session);
    await expect(api.privateRequest(session.nonce, "records/list", {})).rejects.toMatchObject({ status: 401 });
    expect(api.profile()).toBeNull();
  });
});
