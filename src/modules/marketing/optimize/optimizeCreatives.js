/* ชิ้นงานดี · ต้องจับตา · แย่ (อาร์ต 11 ธ.ค.) — จัดกลุ่มจากคำตัดสินของคลัง Creative (adsCreativeRows ในแถวแคมเปญ)
   ไม่ตัดสินใหม่ (สองหน้าต้องไม่ขัดกัน) · เติมข้อสังเกตที่เห็นได้เฉพาะเมื่อมองคู่กับคำตัดสินแคมเปญ */
import { ACTION_RULES } from "../adsOverview.js";
import { OPTIMIZE_RULES } from "./optimizeRules.js";

const GOOD = new Set(["Scale", "Good"]);
const CUT = new Set(["pause", "decrease"]);
const CUT_WORD = { pause: "ควรปิด", decrease: "ควรลดงบ" };

/** rows = แถวที่ optimizeRows ตัดสินแล้ว · คืน { good, watch, bad, counts } แต่ละกลุ่มตัดที่ limit (counts นับก่อนตัด) */
export function creativeVerdicts(rows = [], { limit = 4, rules = OPTIMIZE_RULES, actionRules = ACTION_RULES } = {}) {
  const near = actionRules.fatigueFreq * rules.freshFrequencyShare;
  const good = [], watch = [], bad = [];
  for (const row of rows) {
    const action = row.decision?.action;
    for (const c of row.creatives ?? []) {
      const item = {
        key: `${row.key}::${c.key}`, creative: c.creative, asset: c.asset ?? null, brand: row.brand, brandId: row.brandId,
        campaign: row.name, campaignKey: row.key, campaignAction: action, campaignLabel: row.decision?.label ?? null,
        spend: c.spend, leads: c.leads, cpl: c.cpl, frequency: c.frequency, fatigue: Boolean(c.fatigue),
        verdict: c.action, why: c.why ?? null, next: c.next ?? null,
        share: row.spend > 0 ? c.spend / row.spend : null, insight: null, row: c,
      };
      if (c.action === "Stop" || (c.action === "Fix" && !c.fatigue)) {
        if (item.share != null && item.share >= 0.5) item.insight = `กินงบ ${Math.round(item.share * 100)}% ของแคมเปญ ${row.name}`;
        bad.push(item);
      } else if (c.fatigue || c.action === "Sells" || (c.frequency != null && c.frequency >= near)) {
        // ใกล้ล้าแต่คลังยังบอก "ติดตาม/ผลอยู่ในช่วงปกติ" — เหตุผลเดิมขัดกับที่มาอยู่กลุ่มนี้ บอกเหตุผลจริงแทน
        if (!c.fatigue && c.action !== "Sells") { item.why = `คนเห็นซ้ำใกล้เกณฑ์ล้า (${actionRules.fatigueFreq} ครั้ง) — เตรียมชิ้นใหม่ไว้ก่อนผลตก`; item.next = null; }
        watch.push(item);
      } else if (GOOD.has(c.action)) {
        /* ชิ้นดีในแคมเปญที่ควรปิด/ลด = กลุ่มเป้าหมาย/การตั้งค่าแคมเปญคือปัญหา ไม่ใช่ชิ้นงาน — ปิดแคมเปญแล้วชิ้นดีหายไปด้วย */
        if (CUT.has(action)) item.insight = `ชิ้นนี้ดี แต่แคมเปญ ${row.name} ${CUT_WORD[action]} — ย้ายชิ้นนี้ไปแคมเปญอื่นก่อน${action === "pause" ? "ปิด" : "ลด"}`;
        good.push(item);
      }
    }
  }
  good.sort((a, b) => (a.cpl ?? Infinity) - (b.cpl ?? Infinity));
  bad.sort((a, b) => b.spend - a.spend);
  watch.sort((a, b) => (b.frequency ?? 0) - (a.frequency ?? 0));
  return { good: good.slice(0, limit), watch: watch.slice(0, limit), bad: bad.slice(0, limit), counts: { good: good.length, watch: watch.length, bad: bad.length } };
}
