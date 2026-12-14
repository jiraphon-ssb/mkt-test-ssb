import { createClient } from "@supabase/supabase-js";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import { DAILY_TICK_OFFSETS } from "../supabase/functions/_shared/dailySchedule.js";
import { creativeRequest, morningDeadlines } from "../supabase/functions/_shared/morningWorkers.js";

const local = vi.hoisted(() => ({ db: null }));
vi.mock("../supabase/functions/_shared/adsOAuth.ts", () => ({
  adminClient: () => local.db, isServiceRole: () => true, corsHeaders: () => ({}),
  env: (key) => key === "SUPABASE_URL" ? "https://mock.invalid" : "fixture",
  graphVersion: () => "v26.0", decryptTokenFor: vi.fn(), activeMemberUserIds: vi.fn(),
  json: (_req, body, status = 200) => Response.json(body, { status }),
}));

const start = Date.parse("2026-12-14T07:30:05+07:00");
const iso = (t) => new Date(t).toISOString();
let handler;
beforeAll(async () => {
  vi.stubGlobal("Deno", { serve: (fn) => { handler = fn; } });
  vi.stubGlobal("fetch", vi.fn());
  await import("../supabase/functions/ads-cron/index.ts");
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
afterAll(() => vi.unstubAllGlobals());

it("สงวนเวลาให้ Creative และปิดรับงานก่อนถึงเพดานรอบเดิม", () => {
  const limits = morningDeadlines(start);
  expect(limits.accounts).toBe(start + 235000);
  expect(creativeRequest(limits.finishBy, start)).toEqual({ timeout: 110000, fetchUntil: start + 105000 });
  expect(creativeRequest(limits.finishBy, limits.creatives)).toEqual({ timeout: 60000, fetchUntil: start + 340000 });
  expect(creativeRequest(limits.finishBy, limits.creatives + 1)).toBeNull();
});

it.each([
  ["งานทุกชิ้นช้าเท่าค่าสูงสุด", 37620, 8666, 27977],
  ["งานทุกชิ้นช้าเป็นสองเท่าของ P95", 14822, 9656, 53716],
])("จำลองรอบเช้า Meta 100 บัญชีผ่าน ads-cron เมื่อ%s", async (_, syncMs, checkMs, creativeMs) => {
  vi.useFakeTimers();
  vi.spyOn(console, "log").mockImplementation(() => {});
  const accounts = Array.from({ length: 100 }, (_, i) => ({
    id: String(i), authorization_id: "same", status: "connected", provider: "meta", timezone: "Asia/Bangkok",
  }));
  const runs = accounts.map(({ id }) => ({
    connection_id: id, mode: "backfill", status: "success", range_from: "2026-11-01", range_to: "2026-12-13",
    started_at: iso(start - 86400000), finished_at: iso(start - 86300000),
  }));
  const ticks = [], calls = [], errors = [];
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  let active = 0, peak = 0, tickStart;
  local.db = createClient("https://mock.invalid", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: async (url, init) => {
      const { pathname, searchParams } = new URL(url);
      const table = pathname.split("/").at(-1);
      if (init.method === "DELETE") return new Response(null, { status: 204 });
      if (table === "ad_cron_ticks") {
        if (init.method === "POST") {
          ticks.push(JSON.parse(init.body));
          // Allow time for loading account and run history before the first call.
          await wait(5000);
          return Response.json({ id: String(ticks.length) });
        }
        if (init.method === "PATCH") {
          Object.assign(ticks.at(-1), JSON.parse(init.body));
          return new Response(null, { status: 204 });
        }
        return Response.json(ticks.slice().reverse());
      }
      if (table === "ad_connections") return Response.json(accounts);
      if (table === "ad_sync_runs") {
        const since = searchParams.get("started_at").slice(4);
        return Response.json(runs.filter((r) => r.started_at >= since));
      }
      if (table === "ad_account_snapshots") return Response.json([{ fetched_at: iso(tickStart) }]);
      if (table === "ad_provider_authorizations" || table === "ad_creatives") return Response.json([]);
      errors.push(table);
      return new Response(null, { status: 400 });
    } },
  });
  fetch.mockImplementation(async (url, init) => {
    const fn = new URL(url).pathname.split("/").at(-1);
    if (fn === "sales-sync") return Response.json({ status: "success" });
    const job = JSON.parse(init.body);
    const id = job.connectionId;
    const elapsed = Date.now() - tickStart;
    const started_at = iso(Date.now());
    const duration = { "ads-sync": syncMs, "ads-reconcile": checkMs, "ads-creatives": creativeMs }[fn];
    if (fn !== "ads-sync" && !runs.some((r) => r.mode === "incremental" && r.connection_id === id)) errors.push("stale " + id);
    if (fn === "ads-creatives") {
      if (job.fetchUntil > tickStart + 340000 || job.fetchUntil < Date.now() + duration) errors.push("budget " + id);
    } else if (elapsed >= 235000) errors.push("late " + fn);
    calls.push({ fn, id, elapsed });
    peak = Math.max(peak, ++active);
    await wait(duration);
    active--;
    if (fn === "ads-creatives") return Response.json({ saved: 0, nextCursor: null });
    runs.push({ connection_id: id, started_at, finished_at: iso(Date.now()), mode: job.mode ?? "reconcile",
      status: "success", range_from: job.from, range_to: job.to });
    return Response.json(fn === "ads-sync" ? { rowsWritten: 5 } : { results: [{ ok: true, summary: { passed: true } }] });
  });
  for (const offset of DAILY_TICK_OFFSETS) {
    tickStart = start + offset * 60000;
    vi.setSystemTime(tickStart);
    const response = handler(new Request("https://local.invalid", { method: "POST", body: "{}" }));
    await vi.advanceTimersByTimeAsync(350000);
    expect((await response).status).toBe(200);
    expect(Date.parse(ticks.at(-1).finished_at) - tickStart).toBeLessThan(345000);
  }
  expect(errors).toEqual([]);
  expect(peak).toBe(5);
  expect(calls.some((x) => x.fn === "ads-creatives" && x.elapsed > 235000)).toBe(true);
  expect(calls).toHaveLength(300);
  expect(new Set(calls.map(({ fn, id }) => fn + id)).size).toBe(300);
  expect(ticks.at(-1)).toMatchObject({ status: "success", detail: { pending: 0 } });
}, 20000);
