/* แผงรายละเอียดแคมเปญหน้า Optimize (รื้อ 11 ธ.ค. — อาร์ต "รื้อแล้วทำใหม่") — logic ล้วน มีเทส
   แผง = ใบสั่งงานของแคมเปญเดียว: ทำอะไร → ทำไม (ไม้บรรทัดต้นทุน + สิ่งที่เกณฑ์ดู) → 7 วันเป็นอย่างไร → ชิ้นงาน
   ไม้บรรทัดใช้สเกล log เดียวกับแผนที่ (0.35–5 เท่า) แต่วางแนวนอน: ซ้ายถูก ขวาแพง */
import { ACTION_RULES } from "../adsOverview.js";
import { fmtNum } from "../dash/charts/theme.js";
import { OPTIMIZE_RULES } from "./optimizeRules.js";
import { zoneOf } from "./optimizeExtras.js";

const LO = 0.35, HI = 5;
const round2 = (n) => Math.round(n * 100) / 100;
/* ตัดทศนิยม ไม่ปัด (กติกาตัวเลขทั้งแอป · ตรงกับเหตุผลในแถว) · 2.00 → "2" */
const num = (n) => fmtNum(n, 2).replace(/\.?0+$/, "");
const times = (n) => `${num(n)} เท่า`;
const baht = (n) => `฿${Number(n).toLocaleString("en-US", { maximumFractionDigits: n >= 100 ? 0 : 2 })}`;

/** ตำแหน่งบนไม้บรรทัด (% จากซ้าย) ของ "กี่เท่าของเฉลี่ยแบรนด์" · เกินขอบติดขอบ */
export function rulerX(ratio) {
  const v = Math.min(HI, Math.max(LO, ratio));
  return round2(((Math.log(v) - Math.log(LO)) / (Math.log(HI) - Math.log(LO))) * 100);
}

const ratioOf = (row) => row.cplRatio ?? (row.leads > 0 && row.cpl != null && row.brandCpl ? row.cpl / row.brandCpl : null);

/** เขตตามเกณฑ์ · ขีดเกณฑ์ · จุดแคมเปญ (7 วัน) · จุดรายวัน (เฉพาะวันที่มีแชท) */
export function costRuler(row, rules = OPTIMIZE_RULES) {
  const cuts = [rulerX(rules.increaseBelow), rulerX(rules.decreaseAbove), rulerX(rules.pauseAbove)];
  const zones = [["increase", 0, cuts[0]], ["keep", cuts[0], cuts[1]], ["decrease", cuts[1], cuts[2]], ["pause", cuts[2], 100]]
    .map(([zone, x1, x2]) => ({ zone, x1, x2 }));
  const ticks = [rules.increaseBelow, 1, rules.decreaseAbove, rules.pauseAbove].map((value) => ({ value, x: rulerX(value) }));
  const ratio = row.leads > 0 ? ratioOf(row) : null;
  const here = ratio == null ? null : { ratio, cpl: row.cpl, x: rulerX(ratio), zone: zoneOf(ratio, rules) };
  const s = row.series ?? { days: [], cpl: [] };
  const days = row.brandCpl ? s.days.flatMap((day, i) => {
    const cpl = s.cpl?.[i];
    return cpl == null ? [] : [{ day, cpl, x: rulerX(cpl / row.brandCpl), zone: zoneOf(cpl / row.brandCpl, rules) }];
  }) : [];
  return { zones, ticks, here, days };
}

/** แท่งค่าแอดรายวัน (% ของสเกล) + เส้นงบ/วัน · สเกล = ค่าแอดสูงสุดหรืองบ แล้วแต่อันไหนสูง */
export function dailyBars(row, rules = OPTIMIZE_RULES) {
  const s = row.series ?? { days: [], spend: [], leads: [], cpl: [] };
  const budget = row.decision?.budgetNow ?? null;
  const scale = Math.max(...s.spend.map((n) => n ?? 0), budget ?? 0, 1);
  const days = s.days.map((day, i) => {
    const spend = s.spend[i] ?? 0, leads = s.leads?.[i] ?? 0, cpl = s.cpl?.[i] ?? null;
    return { day, spend, leads, cpl, zone: cpl != null && row.brandCpl ? zoneOf(cpl / row.brandCpl, rules) : null, h: round2((spend / scale) * 100) };
  });
  return { days, budget, budgetY: budget == null ? null : round2((budget / scale) * 100) };
}

const COST_STATE = { increase: "good", keep: "ok", decrease: "bad", pause: "bad" };
function freqCheck(f, rules, actionRules) {
  if (f == null) return null;
  const near = actionRules.fatigueFreq * rules.freshFrequencyShare;
  return { key: "freq", label: "คนเดิมเห็นซ้ำ", value: `${num(f)} ครั้ง`, state: f > actionRules.fatigueFreq ? "bad" : f >= near ? "warn" : "ok",
    note: f > actionRules.fatigueFreq ? `เกิน ${actionRules.fatigueFreq} ครั้ง เริ่มล้า ต้องมีชิ้นงานใหม่` : f >= near ? "ใกล้เกณฑ์ล้า เตรียมชิ้นงานใหม่ไว้" : `เกณฑ์ล้า ${actionRules.fatigueFreq} ครั้ง` };
}
/** สิ่งที่ตัวตัดสินดู — ต่อแถว: ค่า + สถานะ (good / ok / warn / bad / info) + คำอธิบาย · ไม่มีข้อมูลข้อไหน = ไม่ขึ้นข้อนั้น */
export function decisionChecks(row, rules = OPTIMIZE_RULES, actionRules = ACTION_RULES) {
  const out = [];
  const ratio = row.leads > 0 ? ratioOf(row) : null;
  if (ratio != null) {
    const zone = zoneOf(ratio, rules);
    out.push({ key: "cost", label: "ต้นทุนต่อแชท", value: `${baht(row.cpl)} · ${times(ratio)}ของเฉลี่ย`, state: COST_STATE[zone],
      note: `เฉลี่ยแบรนด์ ${baht(row.brandCpl)} · เพิ่มงบเมื่อ ≤ ${times(rules.increaseBelow)} · ลดเมื่อ ≥ ${times(rules.decreaseAbove)} · ปิดเมื่อ ≥ ${times(rules.pauseAbove)}` });
  } else {
    out.push({ key: "cost", label: "ต้นทุนต่อแชท", value: "ยังไม่มีแชท", state: (row.spend ?? 0) > 0 ? "warn" : "info", note: row.brandCpl ? `เฉลี่ยแบรนด์ ${baht(row.brandCpl)}` : null });
  }
  const leads = row.leads ?? 0;
  out.push({ key: "data", label: "ข้อมูลพอตัดสิน", value: `${leads} แชท`, state: leads >= 5 ? "ok" : "warn",
    note: leads >= rules.confidentResults ? "มั่นใจ" : leads >= 5 ? `พอใช้ ถึง ${rules.confidentResults} แชทถึงจะมั่นใจ` : "ข้อมูลน้อย ต้องมีอย่างน้อย 5 แชท" });
  const now = row.decision?.budgetNow;
  if (now) {
    const use = row.days > 0 ? row.spend / row.days / now : null;
    if (use != null) out.push({ key: "use", label: "ใช้งบต่อวัน", value: `${Math.round(use * 100)}%`, state: use >= rules.minUtilization ? "ok" : "warn",
      note: use >= rules.minUtilization ? `ของงบ ${baht(now)}/วัน` : `ของงบ ${baht(now)}/วัน · ต่ำกว่า ${Math.round(rules.minUtilization * 100)}% เพิ่มงบไม่ช่วย` });
  }
  const freq = freqCheck(row.frequency, rules, actionRules);
  if (freq) out.push(freq);
  if (row.budgetRow?.learning) out.push({ key: "learning", label: "ช่วงเรียนรู้", value: "Meta กำลังเรียนรู้", state: "warn", note: "แตะงบตอนนี้ Meta จะเริ่มเรียนรู้ใหม่" });
  if (row.roas != null) out.push({ key: "roas", label: "ROAS (Meta)", value: `${num(row.roas)}×`, state: "info", note: "รายได้ที่ Meta เห็น ÷ ค่าแอด ไม่ใช่ยอดขายจริง" });
  return out;
}

/** ชิ้นงานในแคมเปญ เรียงตามค่าแอด + สัดส่วนต่อค่าแอดแคมเปญ */
export function campaignCreatives(row) {
  const total = row.spend ?? 0;
  return [...(row.creatives ?? [])].sort((a, b) => (b.spend ?? 0) - (a.spend ?? 0))
    .map((c) => ({ ...c, share: total > 0 ? (c.spend ?? 0) / total : 0 }));
}

const pctText = (x) => `${num(x * 100)}%`;
/** หน้าชิ้นงานในแผง (อาร์ต 11 ธ.ค. "ภาพแรกต่อเลย"): ชิ้นนี้ในแคมเปญนี้
    ไม้บรรทัดเดียวกับแคมเปญ — เข็ม = ต้นทุนต่อแชทของชิ้นงาน · ขีด = แคมเปญ (ไม่มีจุดรายวัน: ชิ้นงานไม่มีซีรีส์รายวัน)
    เช็ก = สิ่งที่กฎชิ้นงานดู: ส่วนของค่าแอด · แชทพอไหม · เห็นซ้ำ · CTR ครึ่งแรก → หลัง (ตกเกินเกณฑ์ = เริ่มล้า) */
export function creativeFocus(item, row, rules = OPTIMIZE_RULES, actionRules = ACTION_RULES) {
  const ruler = costRuler({ leads: item.leads, cpl: item.cpl, brandCpl: row.brandCpl }, rules);
  const campRatio = row.leads > 0 ? ratioOf(row) : null;
  ruler.campaign = campRatio == null ? null : { ratio: campRatio, x: rulerX(campRatio) };
  const checks = [];
  const total = row.spend ?? 0;
  if (total > 0) checks.push({ key: "share", label: "ส่วนของค่าแอด", value: `${baht(item.spend ?? 0)} · ${Math.round(((item.spend ?? 0) / total) * 100)}%`, state: "info", note: `ของแคมเปญ ${baht(total)}` });
  const leads = item.leads ?? 0;
  checks.push({ key: "data", label: "แชท", value: `${leads} แชท`, state: leads >= 5 ? "ok" : "warn", note: leads >= 5 ? null : "ยังน้อย ตัดสินชิ้นนี้ได้ไม่ชัด" });
  const freq = freqCheck(item.frequency, rules, actionRules);
  if (freq) checks.push(freq);
  if (item.ctrEarly != null && item.ctrLate != null) {
    const drop = item.ctrDrop ?? (item.ctrEarly > 0 ? (item.ctrEarly - item.ctrLate) / item.ctrEarly : null);
    const falling = drop != null && drop > 0;
    checks.push({ key: "ctr", label: "CTR ครึ่งแรก → หลัง", value: `${pctText(item.ctrEarly)} → ${pctText(item.ctrLate)}`,
      state: falling && drop > actionRules.fatigueCtrDrop ? "bad" : "ok", note: falling ? `ตก ${Math.round(drop * 100)}%` : null });
  }
  if (item.roas != null) checks.push({ key: "roas", label: "ROAS (Meta)", value: `${num(item.roas)}×`, state: "info", note: null });
  return { ruler, checks };
}
