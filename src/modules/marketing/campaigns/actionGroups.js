/* กลุ่ม "สิ่งที่ควรทำ" ของหน้าแคมเปญ (รื้อ UI 9 ธ.ค. 69)
   แถบ "ค่าแอดไปอยู่ไหน" และหัวกลุ่มในตารางใช้ชุดเดียวกัน — ลำดับจากต้องลงมือก่อน ไปหาไม่ต้องทำอะไร
   ป้ายที่ไม่ต้องลงมือ (ติดตาม · ต้นทุนดี · แพงแต่ขายได้ · หยุดใช้เงินแล้ว) รวมเป็น "ปกติ" ป้ายเดิมยังขึ้นในแถว/แผง */
import { DECISION_LABEL } from "../ads/glossary.js";

export const ACTION_GROUPS = [
  { key: "stop",  label: DECISION_LABEL.stop,  tags: ["stop"] },
  { key: "fix",   label: DECISION_LABEL.fix,   tags: ["fix"] },
  { key: "gate",  label: DECISION_LABEL.gate,  tags: ["gate"] },
  { key: "scale", label: DECISION_LABEL.scale, tags: ["scale"] },
  { key: "ok",    label: "ปกติ",               tags: ["watch", "good", "sells", "idle"] },
  { key: "wait",  label: DECISION_LABEL.wait,  tags: ["wait"] },
];

const BY_TAG = new Map(ACTION_GROUPS.flatMap((g) => g.tags.map((t) => [t, g.key])));

/** กลุ่มของแถว — ป้ายที่ไม่รู้จัก/ไม่มีคำตัดสิน = "ok" (ไม่หายไปจากแถบเงิน) */
export const actionGroupOf = (row) => BY_TAG.get(row?.decision?.tag) ?? "ok";

/** ทุกกลุ่มตามลำดับ (ว่างก็มี) พร้อมแถว จำนวน และค่าแอดรวม · คงลำดับแถวตามที่ส่งเข้ามา */
export function groupByAction(rows = []) {
  const groups = ACTION_GROUPS.map((g) => ({ key: g.key, label: g.label, rows: [], count: 0, spend: 0 }));
  const at = Object.fromEntries(groups.map((g) => [g.key, g]));
  for (const r of rows) {
    const g = at[actionGroupOf(r)];
    g.rows.push(r);
    g.count += 1;
    g.spend += r.spend ?? 0;
  }
  return groups;
}
