/* ฟีเจอร์เสริมหน้า Optimize (แผนงาน 5) — ก2 ย้ายงบ · ก3 คาดผล · ก6 วัดผลหลังปรับ · ก7 ค้าง · ข1 รูปแบบชนะ · ข2 ชิ้นงานใหม่ · ค1 แผนงบ · จ3 ลิงก์ */
import { describe, expect, it } from "vitest";
import { optimizeRows } from "../src/modules/marketing/optimize/optimizeModel.js";
import { adsManagerUrl, budgetEvents, campaignDaily, dailyPlan, formatWinner, measureEvent, pairMoves, projectOutcome, refreshList, resultsChangeText, staleDays, budgetBridge, cplTrend, zoneOf, campaignMap, dayZones, moveLinks } from "../src/modules/marketing/optimize/optimizeExtras.js";
import { BRANDS, DATA_THROUGH, ID, RANGE, TODAY, cards, snapshot, CAMPAIGNS, snapshots } from "./fixtures/optimizeJk1.js";

const rows = (opts = {}) => optimizeRows(cards, RANGE, { brands: BRANDS, snapshots, today: TODAY, dataThrough: DATA_THROUGH, roasFromMeta: false, ...opts });
const by = (list) => Object.fromEntries(list.map((r) => [r.name, r]));

describe("ก2 ย้ายงบ", () => {
  it("งบเดือนตึง: ย้าย ฿100 จาก RE PIC (ปิด · ปล่อย ฿200) → VDO หว่าน (ต้องการ +฿100) · ปล่อยเท่ากัน = ตัวปิดก่อนตัวลด", () => {
    const list = rows({ monthTightByBrand: new Set(["b_jk"]) });
    expect(pairMoves(list)).toEqual([{ brandId: "b_jk", from: ID["RE · PIC"], to: ID["NEW · หว่าน · VDO"], amount: 100 }]);
    const vdo = by(list)["NEW · หว่าน · VDO"].decision;
    expect(vdo).toMatchObject({ action: "move", label: "ย้ายงบ", budgetNow: 500, budgetNext: 600 });
    expect(vdo.moveFrom).toEqual([{ campaignId: ID["RE · PIC"], name: "RE · PIC", amount: 100 }]);
    expect(by(list)["RE · PIC"].decision.moveTo).toEqual([{ campaignId: ID["NEW · หว่าน · VDO"], name: "NEW · หว่าน · VDO", amount: 100 }]);
  });
  it("งบเดือนไม่ตึง = ไม่มีย้าย (เพิ่มงบตามปกติ) · ไม่มีตัวลด/ปิดในแบรนด์ = คงไว้", () => {
    expect(pairMoves(rows())).toEqual([]);
    const onlyCheap = rows({ monthTightByBrand: new Set(["b_jk"]), snapshots: snapshots.map((s) => (s.campaign_id === ID["NEW · หว่าน · VDO"] ? s : { ...s, effective_status: "PAUSED" })) });
    expect(by(onlyCheap)["NEW · หว่าน · VDO"].decision.action).toBe("keep");
  });
});

describe("ก3 คาดผลถ้าทำตามทั้งหมด", () => {
  it("JK1: งบรวม −฿300/วัน · ต้นทุนเฉลี่ย ฿27.15 → ≈ ฿22.45 · แชทต่อวันเป็นช่วง (ฝั่งเพิ่มคิด 80–100%)", () => {
    const p = projectOutcome(rows());
    expect(p.budgetDelta).toBe(-300);
    expect(p.costPerResult[0]).toBeCloseTo(11540.71 / 425, 2);
    expect(p.costPerResult[1]).toBeCloseTo(22.45, 1);
    expect(p.resultsPerDay[0]).toBeCloseTo(228 / 7 * 0.2 * 0.8 - (72 / 7 * 0.4 + 18 / 7), 2);
    expect(p.resultsPerDay[1]).toBeCloseTo(228 / 7 * 0.2 - (72 / 7 * 0.4 + 18 / 7), 2);
  });
  it("ไม่มีอะไรต้องทำ = null", () => expect(projectOutcome([])).toBeNull());
});

describe("ก6 จับว่าปรับงบแล้ว + วัดผล", () => {
  const s = (over) => snapshot(CAMPAIGNS[0], over);
  const history = [s({ observed_at: "2026-12-01T01:10:00.000Z" }), s({ frequency_7d: 1.5, observed_at: "2026-12-03T01:10:00.000Z" }),
    s({ daily_budget: 600, observed_at: "2026-12-06T01:10:00.000Z" }), s({ daily_budget: 600, effective_status: "PAUSED", observed_at: "2026-12-09T01:10:00.000Z" })];

  it("งบ/สถานะเปลี่ยนระหว่าง snapshot = เหตุการณ์ (ใหม่→เก่า) · ความถี่เปลี่ยนอย่างเดียวไม่นับ", () => {
    expect(budgetEvents([...history].reverse())).toEqual([
      { campaignId: ID["NEW · หว่าน · VDO"], at: "2026-12-09T01:10:00.000Z", day: "2026-12-09", kind: "status", from: "ACTIVE", to: "PAUSED" },
      { campaignId: ID["NEW · หว่าน · VDO"], at: "2026-12-06T01:10:00.000Z", day: "2026-12-06", kind: "budget", from: 500, to: 600 },
    ]);
  });

  it("วัดก่อน/หลังช่วงยาวเท่ากัน ข้ามวันที่ปรับ · ยังไม่ครบ = pending · ต่าง < 10% = same", () => {
    const series = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08"]
      .map((day, i) => ({ day, spend: 100, leads: i < 4 ? 10 : 5 }));   // ก่อน ฿10 · หลัง ฿20
    const ev = { day: "2026-12-06" };
    expect(measureEvent(ev, series, 3)).toMatchObject({ before: 10, after: 20, status: "worse" });   // ก่อน 2–4 ธ.ค. · หลัง 6–8 ธ.ค.
    expect(measureEvent(ev, series, 7).status).toBe("pending");
    expect(measureEvent(ev, series.map((d) => ({ ...d, leads: 10 })), 3).status).toBe("same");
  });

  it("campaignDaily รวมรายวันของแคมเปญเดียว", () => {
    const d = campaignDaily(cards, ID["RE · PIC"]);
    expect(d).toHaveLength(7);
    expect(d[0]).toMatchObject({ day: "2026-12-04" });
    expect(d.reduce((n, x) => n + x.leads, 0)).toBe(18);
  });
});

describe("ก7 คำแนะนำค้าง", () => {
  const series = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"].map((day) => ({ day, spend: 200, leads: 2 }));
  it("ปิดติดกัน 4 วัน งบเท่าเดิม = ค้าง 4 วัน · เสียไปแล้ว = ค่าแอดหลังวันแรกที่แนะนำ", () => {
    const history = ["2026-12-10", "2026-12-09", "2026-12-08", "2026-12-07"].map((day) => ({ day, action: "pause", budget: 200 }));
    expect(staleDays(history, series)).toEqual({ days: 4, wasted: 600 });
  });
  it("งบเปลี่ยนกลางทาง / คำแนะนำเปลี่ยน = นับใหม่ · วันเดียว = ไม่ค้าง · ไม่ใช่ปิด = ไม่มีเงินเสีย", () => {
    expect(staleDays([{ day: "2026-12-10", action: "pause", budget: 200 }, { day: "2026-12-09", action: "pause", budget: 300 }], series)).toEqual({ days: 1, wasted: null });
    expect(staleDays([{ day: "2026-12-10", action: "decrease", budget: 500 }, { day: "2026-12-09", action: "decrease", budget: 500 }], series)).toEqual({ days: 2, wasted: null });
    expect(staleDays([{ day: "2026-12-10", action: "keep", budget: 500 }, { day: "2026-12-09", action: "keep", budget: 500 }], series)).toEqual({ days: 0, wasted: null });
  });
});

describe("ข1 รูปแบบชิ้นงานที่ชนะ", () => {
  const cr = (creative, spend, leads) => ({ creative, spend, leads, brandId: "b_jk" });
  it("JK: วิดีโอ ฿14.88 vs ภาพ ฿47.27 → วิดีโอชนะ ≈ 3.18 เท่า", () => {
    const w = formatWinner([cr("VDO หว่าน 1", 3393.41, 228), cr("PIC หว่าน 1", 3403.39, 72)]);
    expect(w.winner).toBe("video");
    expect(w.ratio).toBeCloseTo(3.18, 2);
  });
  it("ผลลัพธ์ไม่ถึง 30 ฝั่งใดฝั่งหนึ่ง / ต่างกันไม่ถึง 1.5 เท่า = null", () => {
    expect(formatWinner([cr("VDO a", 300, 20), cr("PIC b", 3000, 60)])).toBeNull();
    expect(formatWinner([cr("VDO a", 1000, 50), cr("PIC b", 1200, 50)])).toBeNull();
  });
});

describe("ข2 · ค1 · จ3", () => {
  it("ชิ้นงานใหม่ที่ต้องเตรียม = ความถี่ 7 วัน ≥ 80% ของเกณฑ์ล้า (2.0) เรียงมาก→น้อย · ตัวที่ควรปิด/ปิดอยู่ไม่นับ", () => {
    expect(refreshList(rows()).map((r) => [r.name, r.frequency])).toEqual([["RE · VDO", 4.97]]);   // RE PIC ควรปิด — ไม่ต้องทำชิ้นใหม่ให้
    const keepAll = rows({ snapshots: snapshots.map((s) => ({ ...s, frequency_7d: s.campaign_id === ID["NEW · หว่าน · VDO"] ? 2.1 : s.frequency_7d })) });
    expect(refreshList(keepAll).map((r) => r.name)).toEqual(["RE · VDO", "NEW · หว่าน · VDO"]);
  });
  it("แผนงบรายวัน: (งบเดือน − ใช้แล้ว) ÷ วันที่เหลือ (รวมวันนี้) เทียบงบที่ตั้งรวม", () => {
    expect(dailyPlan({ monthBudget: 80_000, monthSpend: 20_000, today: "2026-12-11", activeDailyBudgets: [500, 500, 500, 200] }))
      .toEqual({ perDay: 60_000 / 21, setNow: 1700, gap: 60_000 / 21 - 1700, daysLeft: 21 });
    expect(dailyPlan({ monthBudget: null, monthSpend: 1, today: "2026-12-11", activeDailyBudgets: [] })).toBeNull();
  });
  it("ลิงก์ Ads Manager ตัด act_ และเลือกแคมเปญ", () => {
    expect(adsManagerUrl({ accountId: "act_1033951690519268", campaignId: "120200000000000004" }))
      .toBe("https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=1033951690519268&selected_campaign_ids=120200000000000004");
    expect(adsManagerUrl({ accountId: null, campaignId: "1" })).toBeNull();
  });
});

/* รีวิวท้ายงาน: ข้อความคาดผลใช้ค่าสัมบูรณ์ + เลือกคำจากขอบบน → "เพิ่มประมาณ 3–2" / "ลดประมาณ 3–1" / "12–12" */
describe("resultsChangeText", () => {
  it("คร่อมศูนย์ = ใกล้เคียงเดิม พร้อมช่วงมีเครื่องหมาย", () => expect(resultsChangeText([-3, 2])).toBe("ใกล้เคียงเดิม (−3 ถึง +2)"));
  it("ติดลบทั้งช่วง = ลด เรียงน้อยไปมาก", () => expect(resultsChangeText([-4.6, -1.2])).toBe("ลดประมาณ 1–5"));
  it("ปิดอย่างเดียว (ขอบเท่ากัน) = ตัวเลขเดียว", () => expect(resultsChangeText([-12, -12])).toBe("ลดประมาณ 12"));
  it("บวกทั้งช่วง = เพิ่ม", () => expect(resultsChangeText([4, 5])).toBe("เพิ่มประมาณ 4–5"));
  it("ปัดแล้วเป็นศูนย์ = ใกล้เคียงเดิม", () => expect(resultsChangeText([-0.4, 0.3])).toBe("ใกล้เคียงเดิม"));
});

/* หัวหน้าใหม่ (อาร์ต 11 ธ.ค. "uiux ให้สุด"): สะพานงบ งบรวมต่อวันตอนนี้ → หลังทำตามทั้งหมด แยกตามคำตัดสิน */
describe("budgetBridge", () => {
  const rows = optimizeRows(cards, RANGE, { brands: BRANDS, snapshots, today: TODAY, dataThrough: DATA_THROUGH, roasFromMeta: false });
  it("JK1: ตอนนี้ ฿1,700 · ปิด −฿200 · ลด −฿200 · เพิ่ม +฿100 → ฿1,400", () => {
    expect(budgetBridge(rows)).toEqual({ now: 1700, after: 1400, parts: [
      { action: "pause", delta: -200, count: 1 }, { action: "decrease", delta: -200, count: 1 }, { action: "increase", delta: 100, count: 1 },
    ] });
  });
  it("ไม่มีอะไรต้องปรับ = null · แถวไม่มีงบ/ปิดอยู่ไม่นับใน 'ตอนนี้'", () => {
    const keep = rows.map((r) => ({ ...r, decision: { ...r.decision, action: "keep", budgetNext: r.decision.budgetNow } }));
    expect(budgetBridge(keep)).toBe(null);
    const withOff = [...rows, { decision: { action: "off", budgetNow: 900, budgetNext: null } }, { decision: { action: "nobudget", budgetNow: null, budgetNext: null } }];
    expect(budgetBridge(withOff).now).toBe(1700);
  });
});

/* แถวแคมเปญใหม่: ต้นทุนต่อผลลัพธ์รายวันในช่วงตัดสิน + ทิศทาง (3 วันแรกเทียบ 3 วันหลัง) */
describe("cplTrend", () => {
  const day = (d, spend, leads) => ({ day: `2026-12-${String(d).padStart(2, "0")}`, spend, leads });
  const series = [day(3, 999, 1), day(4, 100, 10), day(5, 100, 10), day(6, 100, 10), day(7, 100, 5), day(8, 100, 5), day(9, 100, 5), day(10, 100, 5), day(11, 999, 1)];
  it("เอาเฉพาะวันในช่วง · 3 วันแรก ฿10 → 3 วันหลัง ฿20 = แพงขึ้น 100%", () => {
    const t = cplTrend(series, RANGE);
    expect(t.points.map((p) => p.cpl)).toEqual([10, 10, 10, 20, 20, 20, 20]);
    expect(t.change).toBeCloseTo(1, 6);
  });
  it("วันไม่มีผลลัพธ์ = จุดว่าง (null) · ข้อมูลไม่ถึง 6 วัน หรือฝั่งใดไม่มีผลลัพธ์ = ไม่บอกทิศ", () => {
    expect(cplTrend([day(4, 50, 0), ...series.slice(2, 8)], RANGE).points[0].cpl).toBe(null);
    expect(cplTrend(series.slice(1, 5), RANGE).change).toBe(null);
    expect(cplTrend([day(4, 50, 0), day(5, 50, 0), day(6, 50, 0), day(7, 1, 1), day(8, 1, 1), day(9, 1, 1)], RANGE).change).toBe(null);
  });
});

/* ตัวเอกหน้าใหม่: แผนที่แคมเปญ — แกนตั้ง = ต้นทุนต่อผลลัพธ์กี่เท่าของเฉลี่ยแบรนด์ (log) แบ่งเขตตามเกณฑ์จริง · แกนนอน = ค่าแอด 7 วัน (log) */
describe("zoneOf", () => {
  it("เขตตามเกณฑ์ 0.7 / 1.5 / 2.5 · ไม่มีค่า = null", () => {
    expect([0.5, 0.7, 1, 1.5, 2.49, 2.5, 9].map((v) => zoneOf(v))).toEqual(["increase", "increase", "keep", "decrease", "decrease", "pause", "pause"]);
    expect(zoneOf(null)).toBe(null);
  });
});
describe("campaignMap", () => {
  const row = (key, spend, cpl, leads, action, budgetNow = 100) => ({ key, name: key, spend, cpl, leads, brandCpl: 100, cplRatio: leads ? cpl / 100 : null, decision: { action, budgetNow } });
  const map = campaignMap([row("a", 1000, 50, 20, "increase"), row("b", 4000, 200, 20, "decrease", 400), row("c", 600, null, 0, "pause"), row("off", 900, 100, 9, "off")]);
  it("ไม่เอาแคมเปญที่ปิดอยู่แล้ว · ไม่มีผลลัพธ์ = ติดขอบบน", () => {
    expect(map.points.map((p) => p.key)).toEqual(["a", "b", "c"]);
    const c = map.points.find((p) => p.key === "c");
    expect(c.noResult).toBe(true);
    expect(c.y).toBe(0);
  });
  it("y เป็น % จากบน — 1 เท่า อยู่ระหว่างเส้น 1.5 กับ 0.7 · ถูกกว่าอยู่ต่ำกว่า", () => {
    const at = (v) => map.lines.find((l) => l.value === v).y;
    expect(at(2.5)).toBeLessThan(at(1.5));
    expect(at(1.5)).toBeLessThan(at(1));
    expect(at(1)).toBeLessThan(at(0.7));
    const a = map.points.find((p) => p.key === "a"), b = map.points.find((p) => p.key === "b");
    expect(b.y).toBeLessThan(at(1.5));                // ฿200 = 2 เท่า อยู่ในเขตลด
    expect(a.y).toBeGreaterThan(at(0.7));             // ฿50 = 0.5 เท่า อยู่ในเขตเพิ่ม
  });
  it("x เป็น % ตามค่าแอด (log) · จุดใหญ่ตามงบต่อวัน", () => {
    const a = map.points.find((p) => p.key === "a"), b = map.points.find((p) => p.key === "b");
    expect(b.x).toBeGreaterThan(a.x);
    expect(b.size).toBeGreaterThan(a.size);
    expect(Math.min(...map.points.map((p) => p.x))).toBeGreaterThanOrEqual(0);
    expect(Math.max(...map.points.map((p) => p.x))).toBeLessThanOrEqual(100);
    expect(map.xTicks.length).toBeGreaterThanOrEqual(2);
  });
  it("ไม่มีแคมเปญเลย = null", () => { expect(campaignMap([])).toBe(null); });
});
describe("dayZones", () => {
  it("แต่ละวันเป็นเขตของวันนั้น · วันไม่มีผลลัพธ์ = null", () => {
    const points = [{ day: "d1", cpl: 50 }, { day: "d2", cpl: 120 }, { day: "d3", cpl: 180 }, { day: "d4", cpl: 300 }, { day: "d5", cpl: null }];
    expect(dayZones({ points }, 100).map((d) => d.zone)).toEqual(["increase", "keep", "decrease", "pause", null]);
    expect(dayZones(null, 100)).toEqual([]);
  });
});

describe("moveLinks — เส้นย้ายงบบนแผนที่", () => {
  const row = (key, spend, cpl, action) => ({ key: `k-${key}`, campaignId: key, name: key, spend, cpl, leads: 10, brandCpl: 100, cplRatio: cpl / 100, decision: { action, budgetNow: 100 } });
  const map = campaignMap([row("give", 3000, 300, "pause"), row("take", 1000, 60, "move")]);
  it("ลากจากจุดผู้ให้ไปจุดผู้รับ ตามตำแหน่งบนแผนที่", () => {
    const [l] = moveLinks(map, [{ campaignId: "give", toId: "take", amount: 120 }]);
    const give = map.points.find((p) => p.campaignId === "give"), take = map.points.find((p) => p.campaignId === "take");
    expect(l).toMatchObject({ from: "k-give", to: "k-take", amount: 120, x1: give.x, y1: give.y, x2: take.x, y2: take.y });
  });
  it("ปลายใดไม่อยู่บนแผนที่ = ไม่วาด", () => {
    expect(moveLinks(map, [{ campaignId: "give", toId: "ghost", amount: 50 }])).toEqual([]);
    expect(moveLinks(null, [{ campaignId: "give", toId: "take", amount: 50 }])).toEqual([]);
  });
});
