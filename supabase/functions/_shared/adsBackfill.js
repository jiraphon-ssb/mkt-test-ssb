/* backfill แบบแบ่งช่วง + เติมช่องว่างจากประวัติ run (pure · Deno + vitest ใช้ไฟล์เดียวกัน · เทสใน tests/adsBackfill.test.js)
   ปัญหาเดิม: backfill 90 วันใน Edge Function เดียวชนเพดาน (HTTP 546) → ตอนนี้ client สั่งทีละก้อน ≤10 วัน
   ตรวจรอบที่สำเร็จและช่วงข้อมูลไม่ครบจาก ad_sync_runs เพื่อวางแผนดึงใหม่ */
import { dayIn } from "./dailySchedule.js";
import { ATTRIBUTION_WINDOW_DAYS } from "./openaiAdsReports.js";
import { syncError } from "./metaInsights.js";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const DAY = 86_400_000;
const toTime = (iso) => {
  if (typeof iso !== "string" || !ISO.test(iso)) return NaN;
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso ? t : NaN;
};
const fromTime = (t) => new Date(t).toISOString().slice(0, 10);

export const MAX_HISTORY_DAYS = 180;
export const RECONCILE_MIN_DAYS = 31;      // ตรวจยอด 30 วันจบเมื่อวาน + วันนี้
export const REFRESH_DAYS = 3;             // Meta แก้ยอดย้อนหลังได้ → ดึงซ้ำทุกครั้ง
export const CHUNK_DAYS = 10;              // ก้อนละ ≤10 วัน อยู่ใต้เพดาน Edge Function สบาย (30 วัน ≈ 60 วินาที)
export const MAX_EXPLICIT_SPAN = 14;       // เพดานฝั่ง server ต่อหนึ่งคำขอ
const SYNC_MODES = new Set(["backfill", "incremental"]);

export function coverageWindow(today, backfillDays) {
  const end = toTime(today);
  if (!Number.isFinite(end)) throw syncError("SYNC_RANGE_INVALID");
  const days = Math.min(MAX_HISTORY_DAYS, Math.max(RECONCILE_MIN_DAYS, Math.floor(Number(backfillDays) || 0)));
  return { from: fromTime(end - (days - 1) * DAY), to: today };
}

// One connection at a time. Preserve old coverage on transport failures, but
// explicitly reopen dates rejected by the replacement guard until rewritten.
const rejected = (run) => run.status === "failed" &&
  (run.error_code === "SYNC_PARTIAL_RESULT" || run.error_code === "SYNC_EMPTY_RESULT");
const timeOf = (run) => Date.parse(run.started_at) || Date.parse(run.finished_at) || 0;
function coverageStates(runs, start, end) {
  if (!Number.isFinite(start) || !Number.isFinite(end) || start > end) return [];
  const days = Array((end - start) / DAY + 1).fill("missing");
  const records = runs.filter((r) => SYNC_MODES.has(r?.mode) && (r.status === "success" || rejected(r)))
    .map((r) => ({
      from: Math.max(start, toTime(r.range_from)), to: Math.min(end, toTime(r.range_to)),
      time: timeOf(r), held: rejected(r),
    }))
    .filter((r) => r.from <= r.to)
    .sort((a, b) => a.time - b.time || Number(a.held) - Number(b.held));
  for (const row of records) {
    days.fill(row.held ? "rejected" : "covered", (row.from - start) / DAY, (row.to - start) / DAY + 1);
  }
  return days;
}

export function refreshRejected(runs, today) {
  const end = toTime(today);
  return coverageStates(runs, end - (REFRESH_DAYS - 1) * DAY, end).includes("rejected");
}

/** ช่วงที่ยังขาดหรือรอบล่าสุดถูกปฏิเสธ เรียงเก่าไปใหม่ */
export function coverageGaps(runs = [], from, to) {
  const start = toTime(from);
  const states = coverageStates(runs, start, toTime(to));
  const gaps = [];
  for (let i = 0; i < states.length; i++) {
    if (states[i] === "covered") continue;
    const first = i;
    while (i + 1 < states.length && states[i + 1] !== "covered") i++;
    gaps.push({ from: fromTime(start + first * DAY), to: fromTime(start + i * DAY) });
  }
  return gaps;
}

const spanDays = (range) => (toTime(range.to) - toTime(range.from)) / DAY + 1;

/** จำนวนวันที่ขาดจริง (ไม่นับ 3 วันล่าสุดที่ยอดยังขยับ) — ใช้แสดง "ช่องว่าง" */
export function missingDaysOf(runs, today, backfillDays) {
  const window = coverageWindow(today, backfillDays);
  const stableEnd = fromTime(toTime(today) - REFRESH_DAYS * DAY);
  if (toTime(stableEnd) < toTime(window.from)) return 0;
  return coverageGaps(runs, window.from, stableEnd).reduce((n, gap) => n + spanDays(gap), 0);
}

/** run ของบัญชีนี้ที่นับว่าครอบคลุมวันที่ได้ — run ที่ดึงด้วยเหตุการณ์ผลลัพธ์อื่น (lead_event ไม่ตรง config.leadEvent)
    ไม่นับ เพราะ leads ในแถวยังเป็นเหตุการณ์เดิม → เปลี่ยนเหตุการณ์แล้วช่วงนั้นกลายเป็นช่องว่างให้ดึงใหม่
    run ที่ไม่มี lead_event (Meta · run ก่อนบันทึกค่านี้) หรือบัญชีที่ไม่ได้ตั้ง leadEvent นับเหมือนเดิม */
export function runsCovering(runs = [], connection) {
  const leadEvent = connection?.config?.leadEvent;
  return runs.filter((r) => (r.connection_id ?? r.connectionId) === connection?.id
    && !(leadEvent && r.lead_event && r.lead_event !== leadEvent));
}

/** งานที่ต้องดึง: ช่องว่างในหน้าต่าง + 3 วันล่าสุดเสมอ · แบ่งก้อน ≤10 วัน · ใหม่ไปเก่า · ครบบัญชีหนึ่งก่อนไปบัญชีถัดไป */
export function planSyncJobs({ connections = [], runs = [], todayOf, chunkDays = CHUNK_DAYS, daily = false }) {
  const jobs = [];
  for (const connection of connections) {
    const today = todayOf(connection.timezone);
    const window = coverageWindow(today, connection.config?.backfillDays);
    const own = runsCovering(runs, connection);
    // ChatGPT Ads attributes conversions to the original ad day, up to 30 days back.
    const longWindow = connection.provider === "openai";
    const refreshFrom = fromTime(toTime(today) - (longWindow ? ATTRIBUTION_WINDOW_DAYS : REFRESH_DAYS - 1) * DAY);
    const stableEnd = fromTime(toTime(refreshFrom) - DAY);
    const needed = toTime(stableEnd) >= toTime(window.from) ? coverageGaps(own, window.from, stableEnd) : [];
    // รวมช่วง refresh เข้ากับช่องว่างที่ติดกัน (จะได้ไม่แตกก้อนเล็กโดยไม่จำเป็น)
    const last = needed.at(-1);
    if (daily && longWindow) {
      const completed = own.filter((r) => dayIn(r.finished_at ?? r.started_at, connection.timezone) === today);
      needed.push(...coverageGaps(completed, refreshFrom, today));
    } else if (last && toTime(last.to) + DAY === toTime(refreshFrom)) last.to = today;
    else needed.push({ from: refreshFrom, to: today });

    for (const range of needed.reverse()) {
      for (let end = toTime(range.to); end >= toTime(range.from); end -= chunkDays * DAY) {
        const from = fromTime(Math.max(toTime(range.from), end - (chunkDays - 1) * DAY));
        const to = fromTime(end);
        const isRefreshOnly = to === today && (longWindow || from === refreshFrom);
        jobs.push({ connectionId: connection.id, mode: isRefreshOnly ? "incremental" : "backfill", from, to });
      }
    }
  }
  return jobs;
}

/** ช่วงวันที่ client ส่งมากับ ads-sync — ไม่ส่ง = null · ส่งมาต้องอยู่ในเพดาน ไม่งั้น throw */
export function validateExplicitRange(body = {}, today) {
  if (body.from == null && body.to == null) return null;
  const from = toTime(body.from), to = toTime(body.to), now = toTime(today);
  const oldest = now - (MAX_HISTORY_DAYS - 1) * DAY;
  if (![from, to, now].every(Number.isFinite) || from > to || to > now || from < oldest || (to - from) / DAY + 1 > MAX_EXPLICIT_SPAN) {
    throw syncError("SYNC_RANGE_INVALID");
  }
  return { from: body.from, to: body.to };
}
