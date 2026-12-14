import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const db = { from: vi.fn(), rpc: vi.fn() };
  return { db, service: vi.fn(), decrypt: vi.fn() };
});
vi.mock("../supabase/functions/_shared/adsOAuth.ts", () => ({
  adminClient: () => mocks.db, requireTeamLead: async () => ({ db: mocks.db, user: { id: "lead" } }),
  isServiceRole: mocks.service, activeMemberUserIds: async () => new Set(["owner"]),
  decryptTokenFor: mocks.decrypt, graphVersion: () => "v25.0", env: vi.fn(), metaTokenExpiry: vi.fn(),
  corsHeaders: () => ({}), json: (_req, body, status = 200) => Response.json(body, { status }),
}));
let handler;
const connectionId = "00000000-0000-4000-8000-000000000001";
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { handler = fn; } });
  await import("../supabase/functions/ads-sync/index.ts");
});
afterAll(() => vi.unstubAllGlobals());
const call = (mode) => handler(new Request("https://local.invalid", { method: "POST", body: JSON.stringify({ connectionId, mode }) }));
beforeEach(() => {
  vi.clearAllMocks();
  mocks.service.mockReturnValue(true);
  mocks.decrypt.mockResolvedValue("test");
  mocks.db.from.mockImplementation((table) => {
    const data = {
      ad_connections: { id: connectionId, provider: "meta", external_account_id: "123", authorization_id: "owner", status: "connected" },
      ad_provider_authorizations: { provider: "meta", user_id: "owner", status: "connected" },
    }[table];
    return { select: () => ({ eq: () => ({ maybeSingle: () => ({ data }) }) }) };
  });
  mocks.db.rpc.mockResolvedValue({ data: 2 });
  const edges = { campaigns: { id: "1" }, adsets: { id: "2", campaign_id: "1" }, ads: { id: "3", campaign_id: "1", adset_id: "2" } };
  vi.stubGlobal("fetch", vi.fn(async (url) => Response.json({ data: [edges[new URL(url).pathname.split("/").at(-1)]] })));
});
it("checks Meta without opening a facts run, then repairs only the setting history", async () => {
  expect(await (await call("settings_check")).json()).toEqual({ mode: "settings_check", read: 3, written: 0, error: null });
  expect(mocks.db.rpc).not.toHaveBeenCalled();
  expect(await (await call("settings_repair")).json()).toMatchObject({ read: 3, written: 2, error: null });
  expect(mocks.db.rpc).toHaveBeenCalledTimes(1);
  expect(mocks.db.rpc.mock.calls[0][0]).toBe("record_ad_settings");
  expect([...new Set(mocks.db.from.mock.calls.map(([table]) => table))]).toEqual(["ad_connections", "ad_provider_authorizations"]);
  expect(fetch.mock.calls.every(([, init]) => (init.method ?? "GET") === "GET")).toBe(true);
});
it("never lets the new modes fall through to a full sync for a browser user", async () => {
  mocks.service.mockReturnValue(false);
  for (const mode of ["settings_check", "settings_repair"]) expect((await call(mode)).status).toBe(403);
  expect(mocks.db.from).not.toHaveBeenCalled();
  expect(mocks.db.rpc).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
it("leaves connections alone even on a failed read", async () => {
  mocks.decrypt.mockRejectedValueOnce(new Error("META_TOKEN_INVALID"));
  expect((await call("settings_check")).status).toBeGreaterThanOrEqual(400);
  expect(mocks.db.from).toHaveBeenCalledTimes(2);
  expect(mocks.db.rpc).not.toHaveBeenCalled();
});
