import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

const local = vi.hoisted(() => ({ db: null }));
vi.mock("../supabase/functions/_shared/adsOAuth.ts", () => ({
  adminClient: () => local.db, isServiceRole: () => true, requireTeamLead: vi.fn(),
  activeMemberUserIds: async () => new Set(["tester"]), decryptTokenFor: async () => "fixture",
  graphVersion: () => "v26.0", corsHeaders: () => ({}),
  json: (_request, body, status = 200) => Response.json(body, { status }),
}));

const id = "00000000-0000-4000-8000-000000000001";
const post = (body) => handler(new Request("https://local.invalid", { method: "POST", body }));
let handler;
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { handler = fn; } });
  vi.stubGlobal("fetch", vi.fn());
  await import("../supabase/functions/ads-reconcile/index.ts");
});
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });
afterAll(() => vi.unstubAllGlobals());

it("จับเวลาก่อนเริ่มตรวจบัญชี ใช้วันเดียวกันทั้งสองช่วง และอ่านหน้าที่ถูกจำกัดแถวจนจบ", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const start = "2026-12-14T16:59:59.000Z";
  vi.setSystemTime(new Date(start));
  const pages = [], writes = [], scopes = [];
  fetch.mockImplementation(async () => {
    vi.setSystemTime(Date.now() + 750);
    return Response.json({ data: [{ spend: "25.00" }] });
  });
  local.db = createClient("https://mock.invalid", "fixture", {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const { pathname, searchParams: query } = new URL(url);
      const table = pathname.split("/").at(-1);
      if (init.method === "POST" && table === "ad_sync_runs") {
        writes.push(JSON.parse(init.body));
        return new Response(null, { status: 201 });
      }
      if (init.method !== "GET") return new Response(null, { status: 400 });
      if (table === "ad_connections") {
        scopes.push(query.get("id"));
        return Response.json([{ id, external_account_id: "act_9", timezone: "Asia/Bangkok", authorization_id: "fixture" }]);
      }
      if (table === "mkt_settings") return Response.json([{ ads_control: {} }]);
      if (table === "ad_provider_authorizations") return Response.json([{ user_id: "tester", status: "connected" }]);
      if (table === "ad_sync_runs") return Response.json([]);
      if (table === "ad_daily_facts") {
        const offset = Number(query.get("offset"));
        pages.push([offset, query.get("order"), query.get("connection_id"), new Headers(init.headers).get("Prefer")]);
        return Response.json([{ spend: offset ? 15 : 10 }], { headers: { "Content-Range": offset + "-" + offset + "/2" } });
      }
      return new Response(null, { status: 400 });
    } },
  });
  const res = await post(JSON.stringify({ connectionId: id }));
  expect(await res.json()).toMatchObject({ results: [{ ok: true, summary: { passed: true } }] });
  expect(scopes).toEqual(["eq." + id]);
  expect(pages).toEqual([0, 1, 0, 1].map((offset) => [offset, "id.asc", "eq." + id, "count=exact"]));
  expect(writes).toMatchObject([{
    connection_id: id, mode: "reconcile", status: "success", range_to: "2026-12-13",
    started_at: start, finished_at: "2026-12-14T17:00:00.500Z",
  }]);
});

it("คำขอเจาะบัญชีที่อ่านไม่ได้ต้องไม่กลายเป็นตรวจทุกบัญชี", async () => {
  local.db = { from: vi.fn() };
  for (const payload of ["{", "null", "[]", '{"connectionId":"invalid"}', '{"connectionId":null}', '{"connection_id":"wrong"}']) {
    const res = await post(payload);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "CONNECTION_ID_REQUIRED" });
  }
  expect(local.db.from).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});
