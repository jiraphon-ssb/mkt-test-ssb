import { describe, expect, it } from "vitest";
import { jobOutcome, planCronJobs, planSalesJobs, summarizeTick } from "../supabase/functions/_shared/adsCron.js";
import { salesLookbackFrom } from "../supabase/functions/_shared/salesBridge.js";
import { cronHealth, normalizeCronTicks } from "../src/modules/marketing/ads/adsDataHealth.js";
import { pilotSummary } from "../src/modules/marketing/ads/adsFacts.js";
import { sourceChips, stripVerdict } from "../src/modules/marketing/ads/adsSourceStrip.js";
import { scopeFreshness } from "../src/modules/marketing/ads/adsFreshness.js";

const day = "2026-12-14";
const now = day + "T01:00:00Z";
const yesterday = "2026-12-13";
const tick = (detail, status = "success", started_at = now) => ({ detail, started_at, status });
const ok = { ok: true };
const pending = { ok: false };
const conn = { id: "a", status: "connected", brand_id: "b_td", provider: "openai", authorization_id: "auth",
  last_success_at: now, timezone: "Asia/Bangkok", config: { backfillDays: 31 } };
const run = { connection_id: "a", mode: "incremental", range_from: "2026-11-14", range_to: day, status: "success",
  started_at: "2026-12-14T00:30:00Z", finished_at: "2026-12-14T00:31:00Z" };
describe("รอบเช้า", () => {
  it("งานก่อน 07.30 ไม่นับเป็นรอบเช้าหรือใช้โควตาลองใหม่", () => {
    const before = day + "T00:29:59Z";
    const start = day + "T00:30:00Z";
    const early = tick({ sales: ok, inventory: pending }, "partial", before);
    expect(planSalesJobs([], before, 7)).toEqual([]);
    expect(planSalesJobs([early, early], start, 7).map((j) => j.name)).toEqual(["sales", "inventory"]);
    expect(planSalesJobs([early, tick({ sales: ok, inventory: ok }, "success", start)], now, 8)).toEqual([]);
  });
  it("HTTP 200 แต่ TMK ล้ม ต้องเป็น partial และลองใหม่เฉพาะ TMK ได้อีกครั้ง", () => {
    const sales = jobOutcome("sales-sync", {}, { written: 9, jk: { error: "JK_EMPTY_RESULT" } }, 200);
    expect(sales).toMatchObject({ ok: false, code: "JK_EMPTY_RESULT", retryTasks: ["jk"], partial: true });
    expect(summarizeTick({ extra: [sales] })).toMatchObject({ status: "partial", failed: 1 });
    const ticks = [tick({ sales, inventory: ok }, "partial")];
    expect(planSalesJobs(ticks, now, 8)).toEqual([{ name: "sales", payload: { tasks: ["jk"] } }]);
    expect(planSalesJobs([...ticks, ...ticks], now, 8)).toEqual([]);
    expect(planSalesJobs([tick({ sales: ok, inventory: pending })], now, 8)).toEqual([{ name: "inventory", payload: { inventory: true } }]);
  });
  it("ไม่ตีความผลว่าง คำขอที่ข้าม หรือการตรวจยอดที่ล้มว่าเสร็จ", () => {
    for (const data of [null, {}, { skipped: "SALES_API_NOT_CONFIGURED" }, { status: "partial" }, { goals: { error: "SALES_GOALS_FAILED" } }]) {
      expect(jobOutcome("sales-sync", {}, data, 200).ok).toBe(false);
    }
    expect(jobOutcome("ads-reconcile", {}, { results: [{ ok: false, code: "MISMATCH" }] }, 200).ok).toBe(false);
    expect(jobOutcome("ads-reconcile", {}, { results: [{ ok: true, summary: { passed: false } }] }, 200).ok).toBe(false);
    expect(jobOutcome("ads-sync", {}, { settings: { error: "FAILED" } }, 200).ok).toBe(false);
    expect(jobOutcome("ads-creatives", {}, { nextCursor: "private" }, 200)).toEqual({ ok: false, code: "CREATIVE_PARTIAL", partial: true });
    expect(jobOutcome("ads-creatives", {}, { saved: 7, postMedia: { missingPages: 1 } }, 200).ok).toBe(false);
  });
  it("เตือนเมื่อเลย 08.30 ไทย แม้รอบที่แล้วอายุไม่ถึง 26 ชั่วโมง และรอบมือไม่กลบปัญหา", () => {
    const at = day + "T01:30:00Z";
    const old = tick({}, "success", yesterday + "T01:20:00Z");
    expect(cronHealth(normalizeCronTicks([old]), Date.parse(at) - 1).state).toBe("healthy");
    expect(cronHealth(normalizeCronTicks([old, { ...tick({}), source: "manual" }]), Date.parse(at)).state).toBe("stale");
    const ticks = [tick({ sales: pending }, "partial"), tick({}, "success", day + "T01:10:00Z")];
    expect(cronHealth(normalizeCronTicks(ticks), Date.parse(at)).state).toBe("error");
    ticks.push(tick({ sales: ok }, "success", day + "T01:20:00Z"));
    expect(cronHealth(normalizeCronTicks(ticks), Date.parse(at)).state).toBe("healthy");
  });
  it("รอบว่างหรือการตรวจยอดผ่านของอีกบัญชีไม่ล้างข้อผิดพลาดที่ยังค้าง", () => {
    const at = Date.parse(day + "T01:30:00Z");
    const result = (connectionId, ok) => ({ reconcile: [{ connectionId, ok }] });
    const ticks = [tick(result("a", false), "partial"), tick(result("b", true), "success", day + "T01:10:00Z")];
    expect(cronHealth(normalizeCronTicks(ticks), at).state).toBe("error");
    ticks.push(tick(result("a", true), "success", day + "T01:20:00Z"));
    expect(cronHealth(normalizeCronTicks(ticks), at).state).toBe("healthy");
  });
  it("14 ธันวาคมยังครอบคลุมยอดแก้ 30 พฤศจิกายน และ Ads เก็บการแปลงย้อนหลัง 30 วันพร้อมวันนี้", () => {
    expect(salesLookbackFrom({ to: day })).toBe("2026-11-14");
    const runs = [{ ...run, started_at: yesterday + "T01:00:00Z", finished_at: yesterday + "T01:01:00Z", range_to: yesterday }];
    const dates = [];
    for (let step = 0; step < 6; step++) {
      const [job] = planCronJobs({ runs, connections: [conn], now, todayOf: () => day });
      if (!job) break;
      for (let t = Date.parse(job.from); t <= Date.parse(job.to); t += 86400000) dates.push(new Date(t).toISOString().slice(0,10));
      runs.push({ ...run, mode: job.mode, range_from: job.from, range_to: job.to });
    }
    expect(dates).toHaveLength(31);
    expect(new Set(dates).size).toBe(31);
    expect(dates.sort()[0]).toBe("2026-11-14");
    expect(dates.at(-1)).toBe(day);
  });
});
describe("ความสดรายบัญชี", () => {
  it("Meta สด แต่ ChatGPT ค้างและ CRM ขาดสองแบรนด์ ห้ามขึ้นว่าสดครบ", () => {
    const meta = { ...conn, provider: "meta", id: "m", brand_id: "b_jk" };
    const old = { ...conn, status: "error", last_success_at: "2026-12-10T00:30:00Z" };
    const summary = pilotSummary([meta, old, { ...conn, id: "x", status: "disabled" }],
      [{ connection_id: "m", fact_date: day }, { connection_id: "a", fact_date: "2026-12-09" }], {
        today: day, runs: [{ ...run, connection_id: "m" }, { ...run, range_to: "2026-12-09", finished_at: old.last_success_at }],
      });
    expect(summary).toMatchObject({ accounts: 2, through: "2026-12-09", lastSuccessAt: old.last_success_at });
    expect(scopeFreshness(summary, () => true, "b_jk").through).toBe(yesterday);
    const chips = sourceChips({ today: day, summary, sales: [
      { source: "crm", brand_id: "b_td", fact_date: day }, { source: "tmk", brand_id: "b_jt", fact_date: day },
    ] });
    expect(chips[0].value).toContain("ChatGPT");
    expect(chips[1]).toMatchObject({ tone: "warn", issue: "incomplete" });
    expect(stripVerdict(chips).state).toBe("warn");
  });
  it("วันที่ไม่มีค่าใช้จ่ายแต่ผ่านการดึงนับได้ ส่วนการดึงย้อนหลังวันอื่นไม่ยืนยันเมื่อวาน", () => {
    const read = (runs) => pilotSummary([conn], [], { today: day, runs });
    expect(read([run])).toMatchObject({ through: yesterday, empty: false });
    expect(read([{ ...run, mode: "reconcile" }]).through).toBeNull();
    expect(read([{ ...run, range_to: "2026-12-08" }]).through).toBe("2026-12-08");
    expect(read(null).accountHealth[0].problem).toBe(true);
    expect(read([run, { ...run, started_at: now, status: "failed", error_code: "SYNC_PARTIAL_RESULT" }]).accountHealth[0].blocked).toBe(true);
  });
});
