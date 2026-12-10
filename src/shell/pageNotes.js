/* คำสั้นข้างชื่อหน้าในเมนูปุ่มลอย = เหตุผลที่ควรเข้าไปดู (mockup nav-island 9 ธ.ค. 69)
   ไม่มีอะไรต้องทำ = null (ไม่ขึ้นคำ) · คำสถานะ/ป้ายใช้ชุดเดียวกับหน้านั้นเสมอ ไม่ตั้งชื่อใหม่ในเมนู
   tone: good | near | bad — สีเป็นตัวเสริม คำบอกความหมายอยู่แล้ว */
import { paceLabel } from "../modules/marketing/ads/paceEngine.js";
import { DECISION_LABEL, FATIGUE_LABEL } from "../modules/marketing/ads/glossary.js";
import { groupByAction } from "../modules/marketing/campaigns/actionGroups.js";

const PACE_TONE = { ontrack: "good", warn: "near", bad: "bad" };

/** ภาพรวม: จังหวะยอดเดือนนี้ของแบรนด์ที่ดู (useMonthPulse — โมเดลภาพรวมช่วงเดือนนี้) */
export function overviewNote(pace) {
  if (!pace?.paceState || !PACE_TONE[pace.paceState]) return null;
  return { text: paceLabel(pace.paceState, "higher", pace.paceValue), tone: PACE_TONE[pace.paceState] };
}

/** แคมเปญ: กลุ่มที่ต้องลงมือ — ควรหยุดเร่งกว่าจึงขึ้นก่อน · title บอกครบ */
export function campaignsNote(rows = []) {
  const by = Object.fromEntries(groupByAction(rows).map((g) => [g.key, g.count]));
  const stop = by.stop ?? 0, fix = by.fix ?? 0;
  if (!stop && !fix) return null;
  const title = `${DECISION_LABEL.stop} ${stop} · ${DECISION_LABEL.fix} ${fix} แคมเปญ (เดือนนี้)`;
  return stop ? { text: `${stop} ${DECISION_LABEL.stop}`, tone: "bad", title } : { text: `${fix} ${DECISION_LABEL.fix}`, tone: "near", title };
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
