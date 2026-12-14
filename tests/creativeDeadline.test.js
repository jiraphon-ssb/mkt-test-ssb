import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

const local = vi.hoisted(() => ({ db: null, finish: vi.fn() }));
vi.mock("../supabase/functions/_shared/adsOAuth.ts", () => ({
  adminClient: () => local.db, isServiceRole: () => true, corsHeaders: () => ({}), requireTeamLead: vi.fn(),
  graphVersion: () => "v26.0", decryptTokenFor: () => "fixture", activeMemberUserIds: () => new Set(["member"]),
  json: (_req, data, status = 200) => Response.json(data, { status }),
}));
vi.mock("../supabase/functions/_shared/pipelineRuns.ts", () => ({
  startRun: () => "test", finishRun: local.finish, runCode: (value) => value,
}));

const connectionId = "00000000-0000-4000-8000-000000000001";
let handler;
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { handler = fn; } });
  vi.stubGlobal("fetch", vi.fn());
  await import("../supabase/functions/ads-creatives/index.ts");
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.clearAllMocks(); });
afterAll(() => vi.unstubAllGlobals());

async function scan({ shortened = false, expire = false } = {}) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
  const reads = [], writes = [];
  const fetchUntil = Date.now() + 55000;
  local.db = createClient("https://mock.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const { pathname, searchParams: q } = new URL(url);
      const table = pathname.split("/").at(-1);
      if (table === "ad_connections") return Response.json([{ id: connectionId, provider: "meta", status: "connected",
        external_account_id: "act_123", authorization_id: "test", timezone: "Asia/Bangkok" }]);
      if (table === "ad_provider_authorizations") return Response.json([{ user_id: "member", status: "connected" }]);
      if (table === "ad_daily_facts") {
        const offset = Number(q.get("offset"));
        reads.push([offset, q.get("order")]);
        if (offset && shortened) return Response.json([], { headers: { "Content-Range": "*/2" } });
        return Response.json([{ ad_id: String(11 + offset), spend: 100 }], { headers: { "Content-Range": offset + "-" + offset + "/2" } });
      }
      if (table === "ad_creatives" && init.method === "POST") {
        writes.push(...JSON.parse(init.body));
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 400 });
    } },
  });
  fetch.mockImplementation(async () => {
    if (expire) vi.setSystemTime(fetchUntil + 1);
    return Response.json({ data: ["11","12"].map((id) => ({ id, creative: { id, name: "Sample" } })) });
  });
  const res = await handler(new Request("https://local.invalid", { method: "POST", body: JSON.stringify({ connectionId, fetchUntil }) }));
  return { reads, writes, result: await res.json(), status: local.finish.mock.calls.at(-1)?.[2].status };
}

it("Creative รับข้อมูลครบทั้งสองหน้าก่อนรวบรวมภาพ", async () => {
  const scanResult = await scan();
  expect(scanResult.reads).toEqual([[0, "id.asc"], [1, "id.asc"]]);
  expect(scanResult.writes).toHaveLength(2);
  expect(scanResult.status).toBe("success");
  expect(fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
});
it("อ่านค่าแอดขาดหน้า ห้ามเลือกภาพจากยอดบางส่วน", async () => {
  expect(await scan({ shortened: true })).toMatchObject({ status: "failed", writes: [], result: { error: "SYNC_PARTIAL_RESULT" } });
  expect(fetch).not.toHaveBeenCalled();
});
it("ถ้าคำตอบมาหลังหมดเวลาต้องไม่เขียนภาพและไม่รายงานว่าสำเร็จ", async () => {
  expect(await scan({ expire: true })).toMatchObject({ status: "failed", writes: [], result: { error: "CREATIVE_SYNC_FAILED" } });
});
