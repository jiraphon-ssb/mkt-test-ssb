/* ราง "ความสด" บนการ์ดคำตัดสินหน้า Sync (9 ธ.ค. 69) — pure · เทสใน tests/freshnessTrack.test.js
   ดึงล่าสุด ──●ตอนนี้────── รอบถัดไป : เห็นทันทีว่าข้อมูลที่ดูอยู่ "เก่า" ไปแค่ไหนของรอบ และอีกนานเท่าไหร่จะสดใหม่
   ขีดบนรางทุก everyHours ชั่วโมงตามเวลาไทย (ไทยไม่มีเวลาออมแสง — บวก 7 ชั่วโมงตายตัวได้) */
const HOUR = 3_600_000;
const BKK = 7 * HOUR;
const stamp = (value) => {
  if (value == null) return null;
  const t = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(t) ? t : null;
};
const hh = (t) => `${String(new Date(t + BKK).getUTCHours()).padStart(2, "0")}:00`;

/** null เมื่อวาดไม่ได้ · pct = ตำแหน่ง "ตอนนี้" 0–1 · ticks = [{ pct, label }] */
export function freshnessTrack({ last, next, now = Date.now(), everyHours = 3 } = {}) {
  const from = stamp(last), to = stamp(next), at = stamp(now);
  if (from == null || to == null || at == null || to <= from) return null;
  const span = to - from;
  const step = everyHours * HOUR;
  const ticks = [];
  // ขีดแรก = ชั่วโมงลงตัว (เวลาไทย) ถัดจากดึงล่าสุด
  for (let t = Math.floor((from + BKK) / step) * step + step - BKK; t < to; t += step) ticks.push({ pct: (t - from) / span, label: hh(t) });
  return { pct: Math.min(1, Math.max(0, (at - from) / span)), ticks };
}
