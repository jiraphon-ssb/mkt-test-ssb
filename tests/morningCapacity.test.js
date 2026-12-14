import { describe, expect, it } from "vitest";
import { accountDispatcher, creativeHistory, finalTick, morningCapacity, runPool } from "../supabase/functions/_shared/morningWorkers.js";
import { planCronJobs, planReconcileTargets, planCreativeTargets } from "../supabase/functions/_shared/adsCron.js";
import { DAILY_TICK_OFFSETS } from "../supabase/functions/_shared/dailySchedule.js";
import { cronHealth, normalizeCronTicks } from "../src/modules/marketing/ads/adsDataHealth.js";

const day = "2026-12-14";
const start = Date.parse(day + "T07:30:00+07:00");
const clock = (offset) => new Date(start + offset * 60000).toISOString();
const accounts = (provider) => Array.from({ length: 100 }, (_, i) => ({
  id: String(i), provider, authorization_id: "key" + i, timezone: "Asia/Bangkok", status: "connected", config: {backfillDays:31},
}));

describe("จำลอง 100 บัญชีที่มีประวัติครบถึงเมื่อวานและทุกงานตอบสำเร็จ", () => {
  it.each(["meta", "openai"])("%s ทำรายการครบในหกรอบโดยไม่ยิงซ้ำ", async (provider) => {
    const connections = accounts(provider);
    const capacity = morningCapacity(connections);
    const runs = connections.map((c) => ({ connection_id: c.id, mode: "incremental", status: "success",
      range_from: "2026-11-13", range_to: "2026-12-13", started_at: clock(-1440), finished_at: clock(-1439) }));
    const history = [];
    const synced = new Set(), reconciled = new Set(), scanned = new Set();
    for (const offset of DAILY_TICK_OFFSETS) {
      const now = clock(offset);
      const dispatch = accountDispatcher(connections, Infinity);
      const plan = { connections, runs, now, todayOf: () => day, maxJobs: connections.length };
      const jobs = planCronJobs(plan);
      const batch = await dispatch(jobs, capacity.sync, async (j) => {
        const key = [j.connectionId, j.from, j.to].join("/");
        if (synced.has(key)) throw Error("repeat " + key);
        synced.add(key);
        runs.push({ connection_id: j.connectionId, mode: j.mode, range_from: j.from, range_to: j.to,
          status: "success", started_at: now, finished_at: clock(offset + 1) });
        return { ok: true };
      });
      if (finalTick(now)) expect(batch.deferred).toBe(0);
      if (provider !== "meta") continue;
      const targets = planReconcileTargets({ ...plan, hourOf: () => 8, max: capacity.reconcile });
      for (const id of targets) {
        if (reconciled.has(id)) throw Error("duplicate check");
        reconciled.add(id);
        runs.push({connection_id:id, mode:"reconcile", status:"success", started_at:now, finished_at:clock(offset+2)});
      }
      const creatives = planCreativeTargets({connections, now, refreshedAt:creativeHistory(history, {}, now), max:capacity.creatives})
        .map((connectionId) => ({ connectionId, ok:true, rows:0 }));
      for (const {connectionId} of creatives) {
        if (scanned.has(connectionId)) throw Error("duplicate scan");
        scanned.add(connectionId);
      }
      history.push({ started_at:now, detail:{creatives} });
    }
    expect(synced.size).toBe(provider === "meta" ? 100 : 400);
    if (provider === "meta") {
      expect(reconciled.size).toBe(100);
      expect(scanned.size).toBe(100);
    }
  });
});

it("จำกัดคำขอที่กำลังทำและหยุดเริ่มงานใหม่เมื่อหมดเวลา", async () => {
  let active = 0, peak = 0, elapsed = 0;
  const done = await runPool(Array(100).fill(null), async () => {
    peak = Math.max(peak, ++active);
    await Promise.resolve();
    active--; elapsed++;
    return "ok";
  }, { concurrency: 5, until: 20, clock: () => elapsed });
  expect(peak).toBe(5);
  expect(done.length).toBeLessThanOrEqual(24);
  expect(done.length).toBeGreaterThanOrEqual(20);
  expect(active).toBe(0);
});

it("จำกัดคำขอเฉพาะสิทธิ์ที่ติดโควตา และแสดงงานค้างหลังรอบสุดท้าย", async () => {
  const connections = [{ id:"a", authorization_id:"one" }, { id:"b", authorization_id:"one" }, { id:"c", authorization_id:"two" }];
  const dispatch = accountDispatcher(connections, Infinity, 1);
  const jobs = connections.map((c) => ({ connectionId:c.id }));
  const {done, deferred} = await dispatch(jobs, 3, async (job) =>
    job.connectionId === "a" ? {ok:false,code:"META_RATE_LIMIT"} : {ok:true});
  expect(done.map((j) => j.connectionId)).toEqual(["a","c"]);
  expect(deferred).toBe(1);
  const ticks = normalizeCronTicks([{started_at:clock(50),status:"partial",detail:{pending:deferred}}]);
  expect(cronHealth(ticks, start + 3600000)).toMatchObject({state:"error",label:expect.stringContaining("1 งาน")});
  expect(finalTick(clock(40))).toBe(false);
  expect(finalTick(clock(50))).toBe(true);
});
