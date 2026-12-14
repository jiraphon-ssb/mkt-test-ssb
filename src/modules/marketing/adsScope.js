/* adsScope — ช่วงเวลาของหน้า ads (Overview · แคมเปญ · Creative ใช้ร่วมกัน) ทุกฟังก์ชัน pure มีเทสใน tests/adsCampaigns.test.js */

import { businessMidnight, dayIn } from "../../../supabase/functions/_shared/dailySchedule.js";

export const isoDay = (instant) => dayIn(instant);
const DAY = 86_400_000;
// Calendar calculations use UTC fields on date-only values. Convert to
// actual instants only at the half-open boundaries of a Bangkok report.
const dayOf = (iso) => new Date(`${iso}T00:00:00Z`);
const dateKey = (day) => day.toISOString().slice(0, 10);
export const shiftDay = (iso, n) => dateKey(new Date(+dayOf(iso) + n * DAY));
const mondayOf = (iso) => shiftDay(iso, -((dayOf(iso).getUTCDay() + 6) % 7));
const monthStart = (iso) => iso.slice(0, 7) + "-01";
const bounds = (first, after) => ({
  start: businessMidnight(first).toISOString(),
  end: businessMidnight(after).toISOString(),
});

const ROLLING = { "7d": 7, "14d": 14, "30d": 30 };
const CAPPED = new Set(["7d", "14d", "30d", "mtd", "wtd"]);

/** ข้อมูลครบถึงวันไหน = วันก่อนรอบดึงสำเร็จล่าสุด (เวลาไทย) — รอบเช้า ดึงของเมื่อวานครบทั้งวัน
    (รีวิวโค้ด 28 ก.ย.: เดิมเดาจากวันล่าสุดที่ค่าแอด > 0 ซึ่งผิดเมื่อเมื่อวานทุกบัญชีหยุดจริง) · ไม่รู้ = null */
export function syncedThrough(lastSuccessAt) {
  const at = lastSuccessAt ? new Date(lastSuccessAt) : null;
  if (!at || Number.isNaN(at.getTime())) return null;
  return shiftDay(isoDay(at), -1);
}

/** วันสุดท้ายที่ใช้คิดช่วง "ล่าสุด/นี้" (YYYY-MM-DD) — หลักเดียวกับนาฬิกาจังหวะ (monthClockAsOf)
    วันนี้ยังไม่จบ → อย่างมากถึงเมื่อวาน · ข้อมูลยังไม่ถึงเมื่อวาน (หลังเที่ยงคืนก่อนรอบเช้า) → วันที่มีข้อมูล
    ถอยไม่เกิน 1 วัน (ค้างนานกว่านั้น = ท่อพัง ให้ด่านข้อมูลเก่าบอก) · ไม่รู้ว่าข้อมูลถึงไหน (ข้อมูลตัวอย่าง) = null ไม่ตัด */
export function dataCutoff(today, dataThrough) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dataThrough ?? "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today ?? ""))) return null;
  const yesterday = shiftDay(today, -1), before = shiftDay(today, -2);
  if (dataThrough >= yesterday) return yesterday;
  return dataThrough > before ? dataThrough : before;
}

/** ช่วงเวลา [start, end) เป็น ISO string · key: today · yesterday · wtd · lastWeek · 7d · 14d · 30d · mtd · lastMonth · custom(from,to รวมหัวท้าย)
    สัปดาห์เริ่มวันจันทร์ (ตรงกับปฏิทินในแอพ) */
export function periodRange(key, from, to, now = new Date(), through = null) {
  if (key === "custom" && from && to) return bounds(from, shiftDay(to, 1));
  const today = isoDay(now);
  const last = through && CAPPED.has(key) && through < today ? through : today;
  const end = shiftDay(last, 1);
  if (ROLLING[key]) return bounds(shiftDay(end, -ROLLING[key]), end);
  if (key === "yesterday") return bounds(shiftDay(today, -1), today);
  if (key === "lastWeek") return bounds(shiftDay(mondayOf(today), -7), mondayOf(today));
  if (key === "lastMonth") return bounds(monthStart(shiftDay(monthStart(today), -1)), monthStart(today));
  const first = key === "mtd" ? monthStart(today) : key === "wtd" ? mondayOf(today) : today;
  return bounds(first, end < first ? first : end);
}
/* ย้อนหนึ่งเดือนแบบไม่ล้น: วันที่เกินจำนวนวันของเดือนก่อนตัดเป็นวันสุดท้ายของเดือนนั้น
   (รีวิวโค้ด 28 ก.ย.: setMonth(-1) ทำ 1–30 มี.ค. กลายเป็น 1 ก.พ.–2 มี.ค. นับวันเดียวกันซ้ำทั้งสองฝั่ง) */
const prevMonthDay = (iso) => {
  const [year, month, day] = iso.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  return dateKey(new Date(Date.UTC(year, month - 2, Math.min(day, last))));
};
export function sameDatesLastMonth(range) {
  const from = prevMonthDay(isoDay(range.start));
  const last = Date.parse(range.end) - 1;
  if (last < Date.parse(range.start)) return bounds(from, from);
  return bounds(from, shiftDay(prevMonthDay(isoDay(last)), 1));
}
/** ช่วงเทียบ: เดือนก่อน = วันเดียวกันของเดือนก่อน · ช่วงก่อน = ช่วงยาวเท่ากันก่อนหน้า
    ยกเว้นสัปดาห์นี้ (จ.–วันนี้) เทียบวันเดียวกันของสัปดาห์ก่อน ไม่ใช่ "ปลายสัปดาห์ก่อน" ที่ยาวเท่ากัน */
export function compareRange(period, range, compare) {
  if (compare === "lastMonth") return sameDatesLastMonth(range);
  const start = new Date(range.start), end = new Date(range.end);
  if (period === "wtd") return { start: new Date(+start - 7 * DAY).toISOString(), end: new Date(+end - 7 * DAY).toISOString() };
  return { start: new Date(start.getTime() - (end - start)).toISOString(), end: range.start };
}
/** ฐานเทียบที่ใช้จริง: "เดือนนี้" เทียบวันเดียวกันของเดือนก่อนเสมอ (ยอด/เป้า/จังหวะคิดแบบเดือน · ทุกตัวบนหน้าต้องฐานเดียวกัน) */
export const effectiveCompare = (period, compare) => (period === "mtd" ? "lastMonth" : compare);
/** วันแรก (YYYY-MM-DD) ที่หน้ารายงานต้องมีข้อมูล สำหรับตัวกรองนี้ — ใช้ตัดสินว่าโหลดข้อมูลค่าแอดพอแล้วหรือยัง
    คิดแบบเผื่อ: ช่วงที่เลือก + ช่วงเทียบทั้งสองแบบ (สลับตัวเลือกเทียบแล้วไม่ต้องโหลดเพิ่ม) + เดือนนี้และวันเดียวกันเดือนก่อน (จังหวะ/เป้ารายเดือน)
    และเผื่อ dataCutoff ถอยช่วงไปได้สูงสุด 2 วัน · สัญญา: ตัดข้อมูลก่อนวันนี้แล้วโมเดลทุกหน้าต้องได้ผลเท่าเดิม (tests/factsCoverage.test.js) */
export function factsNeedFrom({ period = "mtd", from = null, to = null } = {}, today = isoDay(new Date())) {
  const anchor = businessMidnight(today);
  let min = null;
  const take = (r) => { if (r?.start && (min === null || r.start < min)) min = r.start; };
  for (const through of [null, shiftDay(today, -1), shiftDay(today, -2)]) {
    const range = periodRange(period, from, to, anchor, through);
    take(range);
    take(compareRange(period, range, "previous"));
    take(compareRange(period, range, "lastMonth"));
    const month = periodRange("mtd", null, null, anchor, through);
    take(month);
    take(sameDatesLastMonth(month));
  }
  return isoDay(new Date(min));
}

export const PERIOD_PRESETS = [
  ["today", "วันนี้"], ["yesterday", "เมื่อวาน"], ["wtd", "สัปดาห์นี้"], ["lastWeek", "สัปดาห์ก่อน"], ["7d", "7 วันล่าสุด"], ["14d", "14 วันล่าสุด"],
  ["30d", "30 วันล่าสุด"], ["mtd", "เดือนนี้"], ["lastMonth", "เดือนก่อน"],
];

export const MONTHS_TH = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
export const MONTHS_TH_FULL = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
export const WEEKDAYS_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

/** ตารางเดือนสำหรับปฏิทิน: แถวละ 7 ช่อง (อา→ส) ช่องนอกเดือนเป็น null · month = 0–11 */
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1));
  const count = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells = Array(first.getUTCDay()).fill(null);
  for (let d = 1; d <= count; d += 1) cells.push(dateKey(new Date(Date.UTC(year, month, d))));
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** ปี พ.ศ. — ทั้งหน้าใช้ พ.ศ. (กราฟ · หน้าบิล · วันที่ในการ์ด) เดิมตัวเลือกช่วงวันใช้ ค.ศ. ตัวเดียว (รีวิว UX 25 ก.ย.) */
export const thaiYear = (gregorianYear) => gregorianYear + 543;

/** ป้ายช่วงวันแบบสั้น: "1 – 14 ก.ย. 2569" · ข้ามเดือน "28 ส.ค. – 14 ก.ย. 2569" · ข้ามปีใส่ปีทั้งคู่ · วันเดียวโชว์วันเดียว */
export function rangeLabel(from, to) {
  const a = dayOf(from), b = dayOf(to);
  const d = (x) => x.getUTCDate(), m = (x) => MONTHS_TH[x.getUTCMonth()], y = (x) => thaiYear(x.getUTCFullYear());
  if (from === to) return `${d(a)} ${m(a)} ${y(a)}`;
  if (y(a) !== y(b)) return `${d(a)} ${m(a)} ${y(a)} – ${d(b)} ${m(b)} ${y(b)}`;
  if (a.getUTCMonth() !== b.getUTCMonth()) return `${d(a)} ${m(a)} – ${d(b)} ${m(b)} ${y(b)}`;
  return `${d(a)} – ${d(b)} ${m(b)} ${y(b)}`;
}
export const daysInclusive = (from, to) => Math.round((dayOf(to) - dayOf(from)) / 86_400_000) + 1;
