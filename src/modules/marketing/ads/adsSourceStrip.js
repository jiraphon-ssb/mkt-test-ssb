/* แถบบอกที่มาของตัวเลขบนหน้า ads (pure · เทสใน tests/adsSourceStrip.test.js)
   หน้าหนึ่งใช้ตัวเลขจาก 3 ระบบ: ค่าแอดจาก Meta · ยอดขาย TD·JD·TA จากระบบขายพี่ทัช · ยอดขาย JUNTAKARN จากระบบ TMK
   แถบเดิมบอกความสดของ Meta อย่างเดียว แล้วเขียนคำว่า "Meta Pilot" ซึ่งไม่ได้บอกอะไรกับคนอ่าน
   กติกา: ไม่รู้ ≠ ศูนย์ · ทุกป้ายต้องมีตัวหนังสือบอกสถานะ ไม่ใช้สีเป็นข้อมูลเดียว */
import { SALE_BRAND_BY_CODE, SALES_SOURCE_BRANDS, SALES_SOURCE_BRAND_IDS } from "../../../../supabase/functions/_shared/salesFacts.js";
import { JK_BRAND_ID, JK_SOURCE } from "../../../../supabase/functions/_shared/jkFacts.js";

const SSB_BRAND_IDS = SALES_SOURCE_BRANDS.map((code) => SALE_BRAND_BY_CODE[code]);
const SSB_SOURCE = "crm";
const DAY = 86_400_000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
/* วันล่าสุดที่ปิดแล้วคือเมื่อวาน ยอดวันนี้ยังเปลี่ยนได้ */
const SALES_OK_LAG = 1;

const dayLabel = (iso) => ISO.test(String(iso ?? ""))
  ? new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short" }).format(new Date(`${iso}T12:00:00`))
  : null;
const lagDays = (iso, today) => (ISO.test(String(iso ?? "")) && ISO.test(String(today ?? ""))
  ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / DAY) : null);

const salesDays = (rows, keep, today) => {
  let latest = null;
  let closed = false;
  for (const row of rows ?? []) {
    if (!keep(row)) continue;
    const day = String(row?.fact_date ?? "");
    if (!ISO.test(day) || (today && day > today)) continue;
    if (lagDays(day, today) === 1) closed = true;
    if (latest === null || day > latest) latest = day;
  }
  return { latest, gap: !!today && latest === today && !closed };
};

/** ป้ายของแหล่งยอดขายหนึ่งแหล่ง — ไม่มีแถวเลย = ยังไม่มีข้อมูล (ไม่ใช่ 0) */
function salesChip({ key, label, latest, today, waitingText }) {
  if (!latest) return { key, label, value: waitingText, tone: "muted", fresh: null, issue: "stale" };
  const lag = lagDays(latest, today);
  return {
    key, label, fresh: latest,
    value: `ถึง ${dayLabel(latest)}${lag === 0 ? " (วันนี้)" : lag === 1 ? " (เมื่อวาน)" : ""}`,
    tone: lag != null && lag > SALES_OK_LAG ? "warn" : "ok", issue: "stale",
  };
}

/** ป้ายทั้งแถบ: ค่าแอด Meta · ยอดขายพี่ทัช · ยอดขาย JUNTAKARN · เป้าเดือนนี้ */
export function sourceChips({ summary = {}, sales = [], salesGoals = [], today = null, month = null } = {}) {
  const ym = month ?? String(today ?? "").slice(0, 7);
  const adDate = summary.accountHealth ? summary.through : summary.to;
  const problems = (summary.accountHealth ?? []).filter((a) => a.problem);
  const names = { meta: "Meta", google: "Google", openai: "ChatGPT", tiktok: "TikTok" };
  const issues = problems.map((a) => [names[a.provider] || a.provider, a.name, a.through ? "ถึง " + dayLabel(a.through) : "ยังยืนยันวันไม่ได้"].join(" "));
  const chips = [{
    key: "meta", label: "ค่าแอด",
    value: issues.length ? issues.join(" · ") : [summary.accounts ? `${summary.accounts} บัญชี` : "ยังไม่มีบัญชี", adDate ? `ถึง ${dayLabel(adDate)}` : "ยังไม่มีข้อมูล"].join(" · "),
    tone: problems.length ? "warn" : !summary.accounts || !adDate ? "muted" : lagDays(adDate, today) > 1 ? "warn" : "ok",
    fresh: adDate ?? null, issue: "stale",
  }];
  const crmDays = SSB_BRAND_IDS.map((id) => salesDays(sales, (row) => (row?.source ?? SSB_SOURCE) === SSB_SOURCE && row?.brand_id === id, today));
  const missing = SALES_SOURCE_BRANDS.filter((_, i) => !crmDays[i].latest);
  const gaps = SALES_SOURCE_BRANDS.filter((_, i) => crmDays[i].gap);
  const crm = salesChip({ key: "sales", label: "ยอดขาย TD · JD · TA", today,
    latest: missing.length ? null : crmDays.map((d) => d.latest).sort()[0], waitingText: "ยังไม่มีข้อมูล" });
  if (missing.length && missing.length < crmDays.length) {
    Object.assign(crm, { tone: "warn", value: "ขาด " + missing.join(" · "), issue: "incomplete" });
  } else if (gaps.length) {
    Object.assign(crm, { tone: "warn", value: "ขาดยอดเมื่อวาน " + gaps.join(" · "), fresh: null, issue: "incomplete" });
  }
  chips.push(crm);
  const jkDays = salesDays(sales, (row) => row?.source === JK_SOURCE && row?.brand_id === JK_BRAND_ID, today);
  const jk = salesChip({ key: "jk", label: "ยอดขาย JUNTAKARN", today, latest: jkDays.latest, waitingText: "รอเชื่อมแหล่งข้อมูล" });
  if (jkDays.gap) Object.assign(jk, { tone: "warn", value: "ขาดยอดเมื่อวาน", fresh: null, issue: "incomplete" });
  chips.push(jk);

  /* เป้าเดือนนี้ — ตัวเลขเทียบเป้าทั้งหน้าอยู่กับเป้าของเดือนนี้ ถ้าขาดแบรนด์ไหนต้องรู้ตรงนี้ ไม่ใช่ไปเจอตอนอ่านกราฟ
     นับทุกแบรนด์ที่มีแหล่งยอดขาย (รวม JUNTAKARN ตั้งแต่ 18 ก.ย. 69) — เป้าอาจมาจากระบบขาย ระบบ TMK หรือตั้งเองก็ได้
     ถือว่า "ตั้งแล้ว" เมื่อมีเป้ายอดขายของเดือนนั้น (ช่องอื่นที่ขาดไปดูได้ในหน้าตั้งค่าเป้า) */
  const withGoal = new Set((salesGoals ?? [])
    .filter((goal) => String(goal?.month ?? "").slice(0, 7) === ym
      && SALES_SOURCE_BRAND_IDS.includes(goal?.brand_id)
      && goal?.sales_target != null)     // 0 = ตั้งใจให้เป็นศูนย์ (กติกาเดียวกับ goalOverrides.js) ไม่ใช่ "ยังไม่ตั้ง"
    .map((goal) => goal.brand_id));
  chips.push({
    key: "goals", label: "เป้าเดือนนี้", fresh: null,
    value: withGoal.size ? `${withGoal.size}/${SALES_SOURCE_BRAND_IDS.length} แบรนด์` : "ยังไม่ตั้งเป้า",
    tone: withGoal.size === SALES_SOURCE_BRAND_IDS.length ? "ok" : withGoal.size ? "warn" : "muted",
    issue: "incomplete",
  });
  return chips;
}

/** ที่มาของแต่ละตัวเลขบนหน้า — จับคู่ ระบบ → ตัวชี้วัด (ของเดิมเป็นชุดคำคั่นจุดที่แยกไม่ออกว่าอะไรคู่กับอะไร) */
export const SOURCE_LEGEND = [
  { from: "ระบบขาย", metrics: "ยอดขาย · เป้า · funnel · คนทักที่ทีมกรอก" },
  { from: "บัญชีโฆษณา", metrics: "ค่าแอด · ผลลัพธ์ที่แต่ละแพลตฟอร์มรายงาน · Creative" },
];

/** หัวแถบ: บอกว่ากำลังดูของจริง และแหล่งไหนยังไม่พร้อม */
export function stripVerdict(chips = []) {
  const warn = chips.filter((chip) => chip.tone === "warn");
  const waiting = chips.filter((chip) => chip.tone === "muted");
  if (warn.length) {
    // ป้ายคนละชนิดใช้คำคนละคำ: แหล่งข้อมูล = "ยังไม่สด" · เป้า = "ยังไม่ครบ"
    const parts = [["stale", "ยังไม่สด"], ["incomplete", "ยังไม่ครบ"]]
      .map(([issue, word]) => { const list = warn.filter((chip) => (chip.issue ?? "stale") === issue); return list.length ? `${list.map((chip) => chip.label).join(" · ")}${word === "ยังไม่ครบ" ? "" : " "}${word}` : null; })
      .filter(Boolean);
    return { state: "warn", text: `ข้อมูลจริง · ${parts.join(" · ")}` };
  }
  if (waiting.length) return { state: "muted", text: `ข้อมูลจริง · ยังไม่มี ${waiting.map((chip) => chip.label).join(" · ")}` };
  return { state: "ok", text: "ข้อมูลจริง · ทุกแหล่งสดและครบ" };
}
