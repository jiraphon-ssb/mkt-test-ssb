/* คำสั้นข้างชื่อหน้าในเมนูปุ่มลอย = เหตุผลที่ควรเข้าไปดู (mockup nav-island 9 ธ.ค. 69)
   ไม่มีอะไรต้องทำ = null (ไม่ขึ้นคำ) · คำสถานะ/ป้ายใช้ชุดเดียวกับหน้านั้นเสมอ ไม่ตั้งชื่อใหม่ในเมนู
   tone: good | near | bad — สีเป็นตัวเสริม คำบอกความหมายอยู่แล้ว */
import { paceLabel } from "../modules/marketing/ads/paceEngine.js";
import { FATIGUE_LABEL } from "../modules/marketing/ads/glossary.js";

const PACE_TONE = { ontrack: "good", warn: "near", bad: "bad" };

/** ภาพรวม: จังหวะยอดเดือนนี้ของแบรนด์ที่ดู (useMonthPulse — โมเดลภาพรวมช่วงเดือนนี้) */
export function overviewNote(pace) {
  if (!pace?.paceState || !PACE_TONE[pace.paceState]) return null;
  return { text: paceLabel(pace.paceState, "higher", pace.paceValue), tone: PACE_TONE[pace.paceState] };
}

/** Optimize แอด: แคมเปญที่วันนี้ต้องแก้ — นับแบบหัวหน้า Optimize (ปิด · ลดงบ · เพิ่มงบ · ย้ายงบ)
    มีต้องปิด = แดง (เร่งกว่า) · title แยกตามสิ่งที่ต้องทำ · ย้ายมาจากเมนูแคมเปญ 11 ธ.ค. (หน้าแคมเปญไม่ตัดสินแล้ว) */
const FIX_ORDER = [["pause", "ปิด"], ["decrease", "ลดงบ"], ["increase", "เพิ่มงบ"], ["move", "ย้ายงบ"]];
export function optimizeNote(rows = []) {
  const count = Object.fromEntries(FIX_ORDER.map(([a]) => [a, rows.filter((r) => r.decision?.action === a).length]));
  const n = FIX_ORDER.reduce((sum, [a]) => sum + count[a], 0);
  if (!n) return null;
  const parts = FIX_ORDER.filter(([a]) => count[a]).map(([a, label]) => `${label} ${count[a]}`);
  return { text: `${n} ต้องแก้`, tone: count.pause ? "bad" : "near", title: [`วันนี้ต้องแก้ ${n} แคมเปญ`, ...parts].join(" · ") };
}

/** Creative: ชิ้นที่ติดธงเริ่มล้า (เกณฑ์เดียวกับคลัง Creative) */
export function creativesNote(rows = []) {
  const n = rows.filter((r) => r.fatigue).length;
  return n ? { text: `${n} ${FATIGUE_LABEL}`, tone: "near", title: `${FATIGUE_LABEL} ${n} ชิ้น (เดือนนี้)` } : null;
}

const dayKey = (d) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** สถานะ Sync: ดึงยอดจริงสำเร็จล่าสุดเมื่อไร · ข้อมูลจำลองไม่มีการดึง = ไม่มีคำ */
export function syncNote({ source, status, lastSuccessAt } = {}, now = new Date()) {
  if (source !== "meta_pilot") return null;
  if (status === "error") return { text: "ดึงไม่สำเร็จ", tone: "bad", title: "โหลดค่าแอดไม่สำเร็จ — เปิดหน้านี้เพื่อดูสาเหตุ" };
  if (!lastSuccessAt) return null;
  const at = new Date(lastSuccessAt);
  if (dayKey(at) === dayKey(now)) {
    const time = at.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
    return { text: time, title: `ดึงค่าแอดสำเร็จล่าสุด ${time} น.` };
  }
  const day = at.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
  return { text: day, tone: "near", title: `ดึงค่าแอดสำเร็จล่าสุด ${day} — วันนี้ยังไม่ได้ดึง` };
}
