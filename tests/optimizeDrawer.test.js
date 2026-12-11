/* แผงรายละเอียดแคมเปญหน้า Optimize (รื้อ 11 ธ.ค. — อาร์ต "รื้อแล้วทำใหม่"): ใบสั่งงานของแคมเปญเดียว
   ไม้บรรทัดต้นทุน (ภาษาเดียวกับแผนที่) · แท่งค่าแอดรายวันเทียบงบ/วัน · สิ่งที่เกณฑ์ดู · ชิ้นงานในแคมเปญ */
import { describe, expect, it } from "vitest";
import { OPTIMIZE_RULES } from "../src/modules/marketing/optimize/optimizeRules.js";
import { campaignCreatives, costRuler, creativeFocus, dailyBars, decisionChecks, rulerX } from "../src/modules/marketing/optimize/optimizeDrawer.js";

const DAYS = ["2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"];
const row = (over = {}) => ({
  key: "c1", name: "Always-on", brand: "TEAMDEE", brandCpl: 100, cpl: 200, cplRatio: 2, leads: 12, spend: 2400, days: 7, frequency: 1.4, roas: null,
  series: { days: DAYS, spend: [300, 400, 0, 350, 450, 500, 400], leads: [2, 2, 0, 1, 3, 2, 2], cpl: [150, 200, null, 350, 150, 250, 200] },
  decision: { action: "decrease", budgetNow: 500, budgetNext: 300, confidence: "ok", why: ["x"] },
  budgetRow: { learning: false },
  creatives: [], ...over,
});

describe("rulerX — สเกล log 0.35–5 เท่า ซ้ายถูก ขวาแพง", () => {
  it("ขอบ = 0 / 100 · เกินขอบติดขอบ · 1 เท่าอยู่ระหว่าง", () => {
    expect(rulerX(0.35)).toBe(0);
    expect(rulerX(5)).toBe(100);
    expect(rulerX(12)).toBe(100);
    expect(rulerX(0.1)).toBe(0);
    expect(rulerX(1)).toBeGreaterThan(30);
    expect(rulerX(1)).toBeLessThan(50);
  });
});

describe("costRuler", () => {
  it("เขตเรียงเพิ่ม → คงไว้ → ลด → ปิด ต่อกันไม่มีช่อง · ขีดอยู่ที่เกณฑ์จริง", () => {
    const r = costRuler(row(), OPTIMIZE_RULES);
    expect(r.zones.map((z) => z.zone)).toEqual(["increase", "keep", "decrease", "pause"]);
    expect(r.zones[0].x1).toBe(0);
    expect(r.zones[3].x2).toBe(100);
    for (let i = 1; i < 4; i++) expect(r.zones[i].x1).toBe(r.zones[i - 1].x2);
    expect(r.ticks.map((t) => t.value)).toEqual([0.7, 1, 1.5, 2.5]);
    expect(r.zones[1].x2).toBe(rulerX(1.5));
  });
  it("จุดของแคมเปญ = ต้นทุน 7 วันเทียบเฉลี่ย · จุดรายวันเฉพาะวันที่มีแชท สีตามเขตวันนั้น", () => {
    const r = costRuler(row(), OPTIMIZE_RULES);
    expect(r.here).toMatchObject({ ratio: 2, cpl: 200, zone: "decrease" });
    expect(r.here.x).toBeCloseTo(rulerX(2));
    expect(r.days).toHaveLength(6);
    expect(r.days.find((d) => d.day === "2026-12-07")).toMatchObject({ zone: "pause" });
    expect(r.days.find((d) => d.day === "2026-12-04")).toMatchObject({ zone: "decrease" });   // ฿150 = 1.5 เท่าพอดี → ลดงบ (≥ 1.5)
  });
  it("ยังไม่มีแชท = ไม่มีจุดแคมเปญ (ไม่วาดที่ 0)", () => {
    const r = costRuler(row({ leads: 0, cpl: null, cplRatio: null }), OPTIMIZE_RULES);
    expect(r.here).toBeNull();
  });
  it("เกณฑ์ที่ตั้งเองในแท็บกฎย้ายขีดตาม", () => {
    const r = costRuler(row(), { ...OPTIMIZE_RULES, decreaseAbove: 2, pauseAbove: 3 });
    expect(r.ticks.map((t) => t.value)).toEqual([0.7, 1, 2, 3]);
    expect(r.here.zone).toBe("decrease");
  });
});

describe("dailyBars", () => {
  it("สเกล = ค่าแอดสูงสุดหรืองบ/วัน แล้วแต่อันไหนสูง · เส้นงบอยู่ที่ % ของสเกล", () => {
    const b = dailyBars(row(), OPTIMIZE_RULES);
    expect(b.days).toHaveLength(7);
    expect(b.days[5]).toMatchObject({ spend: 500, h: 100 });
    expect(b.budgetY).toBe(100);
    expect(b.days[0].h).toBe(60);
    const low = dailyBars(row({ decision: { action: "keep", budgetNow: 1000 } }), OPTIMIZE_RULES);
    expect(low.budgetY).toBe(100);
    expect(low.days[5].h).toBe(50);
  });
  it("วันไม่มีแชท = zone null · ไม่มีงบ = ไม่มีเส้นงบ", () => {
    const b = dailyBars(row({ decision: { action: "nobudget", budgetNow: null } }), OPTIMIZE_RULES);
    expect(b.days[2]).toMatchObject({ leads: 0, cpl: null, zone: null });
    expect(b.budgetY).toBeNull();
  });
});

describe("decisionChecks — สิ่งที่เกณฑ์ดู", () => {
  const byKey = (list) => Object.fromEntries(list.map((c) => [c.key, c]));
  it("ต้นทุนแพง ≥ 1.5 เท่า = bad · แชท 12 = พอใช้ · ใช้งบ 69% = เตือน · คนเห็นซ้ำ 1.4 = ok", () => {
    const c = byKey(decisionChecks(row(), OPTIMIZE_RULES));
    expect(c.cost).toMatchObject({ state: "bad" });
    expect(c.cost.value).toContain("2 เท่า");
    expect(c.data).toMatchObject({ state: "ok", value: "12 แชท" });
    expect(c.use).toMatchObject({ state: "warn" });
    expect(c.use.value).toBe("69%");
    expect(c.freq).toMatchObject({ state: "ok" });
    expect(c.learning).toBeUndefined();
  });
  it("แชทน้อยกว่า 5 = เตือน · เกินเกณฑ์ล้า = bad · กำลังเรียนรู้ = เตือน · ถูกกว่าเฉลี่ย ≤ 0.7 = good", () => {
    const c = byKey(decisionChecks(row({ leads: 3, cplRatio: 0.6, frequency: 2.8, budgetRow: { learning: true } }), OPTIMIZE_RULES));
    expect(c.data.state).toBe("warn");
    expect(c.freq.state).toBe("bad");
    expect(c.learning.state).toBe("warn");
    expect(c.cost.state).toBe("good");
  });
  it("ไม่มีงบจาก Meta = ไม่มีแถวใช้งบ · Meta เห็นยอดขาย = มีแถว ROAS", () => {
    const c = byKey(decisionChecks(row({ decision: { action: "nobudget", budgetNow: null }, roas: 2.88 }), OPTIMIZE_RULES));
    expect(c.use).toBeUndefined();
    expect(c.roas).toMatchObject({ value: "2.88×", state: "info" });
  });
});

describe("campaignCreatives", () => {
  it("เรียงตามค่าแอด · สัดส่วนต่อค่าแอดแคมเปญ", () => {
    const list = campaignCreatives(row({ creatives: [{ key: "a", spend: 600 }, { key: "b", spend: 1200 }, { key: "c", spend: 0 }] }));
    expect(list.map((c) => c.key)).toEqual(["b", "a", "c"]);
    expect(list[0].share).toBe(0.5);
    expect(list[2].share).toBe(0);
  });
});

/* หน้าชิ้นงานในแผง (อาร์ต 11 ธ.ค. "ภาพแรกต่อเลย"): ชิ้นนี้ในแคมเปญนี้ — ไม้บรรทัดเดียวกับแคมเปญ (เข็มชิ้นงาน + ขีดแคมเปญ)
   แล้วเช็กสั้นๆ ว่าทำไมได้คำตัดสินนี้: ส่วนของค่าแอด · แชทพอไหม · เห็นซ้ำ · CTR ครึ่งแรก → หลัง */
describe("creativeFocus — ชิ้นงานนี้ในแคมเปญนี้", () => {
  const camp = row({ cpl: 120, cplRatio: 1.2, spend: 4000 });
  const item = { key: "k", creative: "VDO 1", spend: 1000, leads: 4, cpl: 250, frequency: 2.6, ctrEarly: 0.02, ctrLate: 0.012, ctrDrop: 0.4, roas: null };

  it("ไม้บรรทัด: เข็ม = ต้นทุนชิ้นงานเทียบเฉลี่ยแบรนด์ · ขีด = แคมเปญ", () => {
    const f = creativeFocus(item, camp, OPTIMIZE_RULES);
    expect(f.ruler.here).toMatchObject({ ratio: 2.5, cpl: 250, zone: "pause" });
    expect(f.ruler.days).toEqual([]);
    expect(f.ruler.campaign).toMatchObject({ ratio: 1.2, x: rulerX(1.2) });
  });

  it("เช็ก: ส่วนของค่าแอด (info) · แชทน้อย (warn) · เห็นซ้ำเกินเกณฑ์ล้า (bad) · CTR ตกเกินเกณฑ์ (bad)", () => {
    const f = creativeFocus(item, camp, OPTIMIZE_RULES, { fatigueFreq: 2.5, fatigueCtrDrop: 0.25 });
    const by = Object.fromEntries(f.checks.map((c) => [c.key, c]));
    expect(by.share).toMatchObject({ value: "฿1,000 · 25%", state: "info" });
    expect(by.data).toMatchObject({ value: "4 แชท", state: "warn" });
    expect(by.freq.state).toBe("bad");
    expect(by.ctr).toMatchObject({ value: "2% → 1.2%", state: "bad", note: "ตก 40%" });
    expect(by.cost).toBeUndefined();   // ไม้บรรทัดบอกแล้ว
  });

  it("ยังไม่มีแชท = ไม่มีเข็ม · CTR ไม่ครบสองครึ่ง = ไม่มีข้อ CTR · แคมเปญไม่มีแชท = ไม่มีขีดแคมเปญ", () => {
    const f = creativeFocus({ ...item, leads: 0, cpl: null, ctrLate: null }, row({ leads: 0, cpl: null, cplRatio: null }), OPTIMIZE_RULES);
    expect(f.ruler.here).toBeNull();
    expect(f.ruler.campaign).toBeNull();
    expect(f.checks.find((c) => c.key === "ctr")).toBeUndefined();
  });

  it("CTR ไม่ตก (หรือขึ้น) = ok", () => {
    const f = creativeFocus({ ...item, ctrEarly: 0.01, ctrLate: 0.012, ctrDrop: -0.2 }, camp, OPTIMIZE_RULES, { fatigueFreq: 2.5, fatigueCtrDrop: 0.25 });
    expect(f.checks.find((c) => c.key === "ctr")).toMatchObject({ state: "ok", note: null });
  });
});
