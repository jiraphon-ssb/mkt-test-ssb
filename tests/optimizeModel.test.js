/* ตัวตัดสินหน้า Optimize แอด (แผนงาน 4) — fixture = ข้อมูลจริง JK1 7 วัน (สเปกข้อ 3) */
import { describe, expect, it } from "vitest";
import { latestBudgets, optimizeDecision, optimizeRows, OPTIMIZE_RULES, roasTrendOf } from "../src/modules/marketing/optimize/optimizeModel.js";
import { BRANDS, CAMPAIGNS, DATA_THROUGH, ID, PREV_RANGE, RANGE, TODAY, campaignCards, cards, snapshot, snapshots } from "./fixtures/optimizeJk1.js";

const run = (over = {}) => optimizeRows(over.cards ?? cards, RANGE, { brands: BRANDS, snapshots: over.snapshots ?? snapshots, today: TODAY, dataThrough: DATA_THROUGH, roasFromMeta: false, ...over.opts });
const byName = (rows) => Object.fromEntries(rows.map((r) => [r.name, r]));

describe("optimizeRows — fixture JK1", () => {
  const rows = byName(run());

  it("VDO หว่าน = เพิ่ม ฿500→฿600 · RE VDO = คงไว้ (เตือนเห็นซ้ำ) · PIC หว่าน = ลด ฿500→฿300 · RE PIC = ปิด", () => {
    expect(rows["NEW · หว่าน · VDO"].decision).toMatchObject({ action: "increase", label: "เพิ่มงบ", budgetNow: 500, budgetNext: 600 });
    expect(rows["RE · VDO"].decision).toMatchObject({ action: "keep", label: "คงไว้", budgetNow: 500, budgetNext: 500 });
    expect(rows["RE · VDO"].decision.note).toContain("4.97");
    expect(rows["NEW · หว่าน · PIC"].decision).toMatchObject({ action: "decrease", label: "ลดงบ", budgetNow: 500, budgetNext: 300 });
    expect(rows["RE · PIC"].decision).toMatchObject({ action: "pause", label: "ปิด", budgetNow: 200, budgetNext: 0 });
  });

  it("แถวมี campaignId + accountId จากการ์ด (ใช้ทำลิงก์ Ads Manager)", () => {
    expect(rows["RE · PIC"]).toMatchObject({ campaignId: ID["RE · PIC"], accountId: "act_1033951690519268" });
  });

  it("เรียง ปิด → ลด → เพิ่ม → คงไว้", () => {
    expect(run().map((r) => r.decision.action)).toEqual(["pause", "decrease", "increase", "keep"]);
  });

  it("เพิ่มงบจาก CPL ต้องมีข้อความ 'ตัดสินจากต้นทุนต่อแชท — ยังไม่รู้ยอดขายของแคมเปญนี้'", () => {
    expect(rows["NEW · หว่าน · VDO"].decision.why.join(" ")).toContain("ตัดสินจากต้นทุนต่อแชท — ยังไม่รู้ยอดขายของแคมเปญนี้");
  });

  it("confidence: ผลลัพธ์ 228 = high · 18 = ok · 3 = low", () => {
    expect(rows["NEW · หว่าน · VDO"].decision.confidence).toBe("high");
    expect(rows["RE · PIC"].decision.confidence).toBe("ok");
    const few = byName(run({ cards: [...cards.filter((c) => c.campaign_id !== ID["RE · PIC"]), ...campaignCards(CAMPAIGNS[3], { leads: 3, spend: 100 })] }));
    expect(few["RE · PIC"].decision).toMatchObject({ action: "wait", confidence: "low" });
  });

  it("แคมเปญเปลี่ยนชื่อกลางสัปดาห์ (id เดิม) = แถวเดียว ใช้ชื่อล่าสุดจาก snapshot", () => {
    const c = CAMPAIGNS[0];
    const renamed = [...cards.filter((x) => x.campaign_id !== c.id),
      ...campaignCards(c, { days: 3, spend: c.spend * 3 / 7, leads: 98, name: "หว่าน VDO เก่า" }),
      ...campaignCards(c, { startIso: "2026-12-07T00:00:00.000Z", days: 4, spend: c.spend * 4 / 7, leads: 130, name: "NEW · หว่าน · VDO" })];
    const list = run({ cards: renamed });
    expect(list.filter((r) => r.campaignId === c.id)).toHaveLength(1);
    expect(list.find((r) => r.campaignId === c.id)).toMatchObject({ name: "NEW · หว่าน · VDO", leads: 228 });
  });

  it("ไม่ใช่ Meta (Google/ChatGPT) ไม่อยู่ในหน้านี้", () => {
    const google = campaignCards({ id: "g1", name: "Search", spend: 1000, leads: 10, frequency: 1 }).map((c) => ({ ...c, ad_platform: "Google Ads", brief: { channels: ["Google Ads"] } }));
    expect(run({ cards: [...cards, ...google] }).map((r) => r.name)).not.toContain("Search");
  });
});

it("การจัดกลุ่มไม่สลับงบ ชื่อ หรือผลตอบแทนเมื่อคนละบัญชีมีรหัสเดียวกัน", () => {
  const c = CAMPAIGNS[0];
  const make = (connection_id, name, budget) => ({
    cards: campaignCards(c).map((card) => ({ ...card, connection_id, account_id: connection_id })),
    snapshot: { ...snapshot(c), connection_id, campaign_name: name, daily_budget: budget },
  });
  const a = make("a", "ชุด A", 500), b = make("b", "ชุด B", 900);
  const rows = run({ cards: [...a.cards, ...b.cards], snapshots: [a.snapshot,b.snapshot], opts: { prevRange: PREV_RANGE } });
  expect(rows.map((r) => [r.accountId, r.name, r.budgetRow.daily_budget]).sort()).toEqual([["a","ชุด A",500],["b","ชุด B",900]]);
});

describe("optimizeDecision — กรณีพิเศษ", () => {
  const rows = byName(run());
  const vdo = rows["NEW · หว่าน · VDO"];
  const decide = (row, budget, opts = {}) => optimizeDecision(row, { budget, today: TODAY, rules: OPTIMIZE_RULES, ...opts });

  it("ไม่มี snapshot = nobudget · budget_level adset = unsupported (ไม่มีตัวเลขงบ)", () => {
    expect(decide(vdo, null)).toMatchObject({ action: "nobudget", budgetNow: null, budgetNext: null });
    expect(decide(vdo, snapshot(CAMPAIGNS[0], { budget_level: "adset", daily_budget: null }))).toMatchObject({ action: "unsupported", budgetNow: null, budgetNext: null });
  });

  it("ปิดอยู่ใน Meta แล้ว = off (ไม่แนะนำซ้ำ)", () => {
    expect(decide(rows["RE · PIC"], snapshot(CAMPAIGNS[3], { effective_status: "PAUSED" })).action).toBe("off");
  });

  it("ใช้งบ 60% = คงไว้ ไม่ใช่เพิ่ม", () => {
    const d = decide(vdo, snapshot(CAMPAIGNS[0], { daily_budget: 800 }));
    expect(d.action).toBe("keep");
    expect(d.note).toContain("ใช้ไม่หมด");
  });

  it("learning = ไม่เพิ่มไม่ลด แต่ปิดได้", () => {
    expect(decide(vdo, snapshot(CAMPAIGNS[0], { learning: true })).action).toBe("learning");
    expect(decide(rows["NEW · หว่าน · PIC"], snapshot(CAMPAIGNS[2], { learning: true })).action).toBe("learning");
    expect(decide(rows["RE · PIC"], snapshot(CAMPAIGNS[3], { learning: true })).action).toBe("pause");
  });

  it("ความถี่ 7 วันถึงเกณฑ์ล้า = ไม่เพิ่ม · บอกให้เตรียมชิ้นงาน", () => {
    const d = decide(vdo, snapshot(CAMPAIGNS[0], { frequency_7d: 2.6 }));
    expect(d.action).toBe("keep");
    expect(d.note).toContain("ชิ้นงานใหม่");
  });

  it("งบเดือนใช้เร็วกว่าแผน = ยังไม่เพิ่ม รอย้ายงบ (wantsIncrease เก็บไว้ให้ย้ายงบ)", () => {
    const d = decide(vdo, snapshots[0], { monthTight: true });
    expect(d.action).toBe("keep");
    expect(d.wantsIncrease).toBe(100);
  });

  it("ลดแล้วไม่ต่ำกว่า minDailyBudget · ปัดหลักสิบ (เพิ่มขึ้น ลดลง)", () => {
    expect(decide(rows["NEW · หว่าน · PIC"], snapshot(CAMPAIGNS[2], { daily_budget: 50 })).budgetNext).toBe(OPTIMIZE_RULES.minDailyBudget);
    expect(decide(rows["NEW · หว่าน · PIC"], snapshot(CAMPAIGNS[2], { daily_budget: 485 })).budgetNext).toBe(290);   // 291 → 290
    const cheap = { ...vdo, spend: 433 * 7 * 0.95 };
    expect(decide(cheap, snapshot(CAMPAIGNS[0], { daily_budget: 433 })).budgetNext).toBe(520);   // 519.6 → 520
  });

  it("งบตลอดแคมเปญ: มีวันจบ = คิดเป็นต่อวันจากงบคงเหลือ · ไม่มีวันจบ = คำตัดสินอย่างเดียว ไม่มีตัวเลข", () => {
    const life = snapshot(CAMPAIGNS[2], { daily_budget: null, lifetime_budget: 20_000, budget_remaining: 5000, stop_time: "2026-12-21T00:00:00+0700" });
    expect(decide(rows["NEW · หว่าน · PIC"], life)).toMatchObject({ action: "decrease", budgetNow: 500, budgetNext: 300 });   // 5000 ÷ 10 วัน
    const open = snapshot(CAMPAIGNS[2], { daily_budget: null, lifetime_budget: 20_000, budget_remaining: 5000, stop_time: null });
    expect(decide(rows["NEW · หว่าน · PIC"], open)).toMatchObject({ action: "decrease", budgetNow: null, budgetNext: null });
  });

  it("ROAS ≥ fixRoas = ไม่ลด/ไม่ปิด (แพงแต่ขายได้)", () => {
    const d = decide({ ...rows["RE · PIC"], roas: 2.4 }, snapshots[3]);
    expect(d.action).toBe("keep");
    expect(d.note).toContain("ขายได้");
  });
});

describe("ROAS ขึ้น", () => {
  const withRoas = (nowRev, prevRev, purchases) => [
    ...cards.filter((c) => c.campaign_id !== ID["NEW · หว่าน · VDO"]),
    ...campaignCards(CAMPAIGNS[0], { revenue: nowRev / 7, purchases: purchases / 7 }),
    ...campaignCards(CAMPAIGNS[0], { startIso: PREV_RANGE.start, revenue: prevRev / 7, purchases: 1 }),
  ];

  it("ROAS ขึ้น ≥10% + ซื้อ ≥2 = roasUp true · ซื้อ 1 ครั้ง = false · ไม่มีช่วงก่อน = false", () => {
    const up = roasTrendOf(withRoas(5000, 4000, 7), ID["NEW · หว่าน · VDO"], RANGE, PREV_RANGE);
    expect(up).toMatchObject({ up: true, purchases: 7 });
    expect(up.now).toBeCloseTo(5000 / 3393.41, 4);
    expect(roasTrendOf(withRoas(5000, 4000, 1), ID["NEW · หว่าน · VDO"], RANGE, PREV_RANGE).up).toBe(false);
    expect(roasTrendOf(withRoas(4300, 4000, 7), ID["NEW · หว่าน · VDO"], RANGE, PREV_RANGE).up).toBe(false);   // +7.5%
    expect(roasTrendOf(cards, ID["NEW · หว่าน · VDO"], RANGE, PREV_RANGE).up).toBe(false);
  });

  it("เพิ่มงบ + ROAS ขึ้น = ขึ้นก่อนในกลุ่มเพิ่ม พร้อมป้าย", () => {
    // VDO 2 ใช้เงินมากกว่าและถูกกว่า (เฉลี่ยแบรนด์ใหม่ ≈ ฿21.96) — ปกติขึ้นก่อน แต่ ROAS ไม่ขึ้น
    const vdo2 = { id: "120200000000000009", name: "NEW · หว่าน · VDO 2", spend: 3500, leads: 260, frequency: 1.1, budget: 500 };
    const two = [...withRoas(5000, 4000, 7), ...campaignCards(vdo2)];
    const rows = optimizeRows(two, RANGE, { brands: BRANDS, snapshots: [...snapshots, snapshot(vdo2)],
      today: TODAY, dataThrough: DATA_THROUGH, roasFromMeta: false, prevRange: PREV_RANGE });
    const inc = rows.filter((r) => r.decision.action === "increase");
    expect(inc.map((r) => r.name)).toEqual(["NEW · หว่าน · VDO", "NEW · หว่าน · VDO 2"]);   // VDO 2 ถูกกว่าแต่ ROAS ไม่ขึ้น
    expect(inc[0].decision.roasUp).toBe(true);
    expect(inc[0].decision.why.join(" ")).toContain("ROAS");
  });
});

/* รีวิวท้ายงาน: ทีมเพิ่มงบตามคำแนะนำแล้ว วันรุ่งขึ้นเฉลี่ย 7 วันยังปนวันงบเก่า → ขึ้น "งบยังใช้ไม่หมด" ผิด
   แก้: เห็นงบเปลี่ยนใน snapshot = วัดการใช้งบเฉพาะวันเต็มหลังวันที่เห็นการเปลี่ยน · ยังไม่มีวันเต็ม = รอดูผลก่อน */
describe("ใช้งบหมดไหม — นับหลังปรับงบล่าสุด", () => {
  const vdo = CAMPAIGNS[0];
  const cardsAfterRaise = [
    ...cards.filter((c) => c.campaign_id !== vdo.id),
    ...campaignCards(vdo, { days: 5, spend: 1500, leads: 160 }),                                       // 4–8 ธ.ค. ฿300/วัน (งบ ฿400)
    ...campaignCards(vdo, { startIso: "2026-12-09T00:00:00.000Z", days: 2, spend: 1560, leads: 68 }),   // 9–10 ธ.ค. ฿780/วัน (งบ ฿800)
  ];
  const raised = (seenAt) => [
    ...snapshots.filter((s) => s.campaign_id !== vdo.id),
    snapshot(vdo, { daily_budget: 400, observed_at: "2026-12-03T01:12:00.000Z" }),
    snapshot(vdo, { daily_budget: 800, observed_at: seenAt }),
  ];

  it("เห็นงบ ฿400→฿800 วันที่ 9 = วัดจากวันที่ 10 (฿780 ÷ ฿800) → ใช้งบหมด ไม่ขึ้น 'ใช้ไม่หมด'", () => {
    const d = byName(run({ cards: cardsAfterRaise, snapshots: raised("2026-12-09T01:12:00.000Z") }))["NEW · หว่าน · VDO"].decision;
    expect(d.note ?? "").not.toContain("ใช้ไม่หมด");
    expect(d).toMatchObject({ action: "increase", budgetNow: 800 });
  });

  it("เพิ่งเห็นงบเปลี่ยนเมื่อวาน (ยังไม่มีวันเต็มหลังปรับ) = คงไว้ รอดูผลก่อน ไม่แนะนำเพิ่มซ้ำ", () => {
    const d = byName(run({ cards: cardsAfterRaise, snapshots: raised("2026-12-10T01:12:00.000Z") }))["NEW · หว่าน · VDO"].decision;
    expect(d.action).toBe("keep");
    expect(d.note).toBe("เพิ่งปรับงบ — รอดูผลอย่างน้อย 1 วันเต็มก่อนเพิ่มอีก");
  });

  it("มี snapshot แถวเดียว (ไม่เคยเห็นการเปลี่ยน) = วัดทั้ง 7 วันเหมือนเดิม", () => {
    const d = optimizeDecision(byName(run())["NEW · หว่าน · VDO"], { budget: snapshot(vdo, { daily_budget: 800 }), today: TODAY, rules: OPTIMIZE_RULES });
    expect(d.note).toContain("ใช้ไม่หมด");
  });
});

/* รีวิวท้ายงาน: สเปกข้อ 3 กฎ 1 — ใช้เงิน ≥ 3 เท่าของเฉลี่ยแล้วไม่มีผลลัพธ์ = ปิด · ขั้นต่ำผลลัพธ์ 5 ใช้กับเพิ่ม/ลดเท่านั้น
   เดิมรับกฎรอข้อมูลของหน้าแคมเปญมา (ผลลัพธ์ < 5 และใช้ไม่ถึง ฿500 = รอ) → แคมเปญเผาเงิน ฿400 ไม่ได้สักแชทขึ้น "รอข้อมูล" */
describe("ปิดแม้ผลลัพธ์ยังไม่ถึง 5 (สเปกกฎ 1)", () => {
  const extra = (c) => run({ cards: [...cards, ...campaignCards(c)], snapshots: [...snapshots, snapshot(c)] });
  it("ใช้ ฿400 (≥ 3 เท่าของเฉลี่ย ~฿28) ไม่มีผลลัพธ์ = ปิด", () => {
    const d = byName(extra({ id: "120200000000000010", name: "NEW · ทดลอง · PIC", budget: 100, spend: 400, leads: 0, frequency: 1.2 }))["NEW · ทดลอง · PIC"].decision;
    expect(d).toMatchObject({ action: "pause", budgetNow: 100, budgetNext: 0, confidence: "low" });
    expect(d.why[0]).toContain("ยังไม่มีแชท");
  });
  it("ใช้ ฿400 ได้ 2 ผลลัพธ์ (฿200 ต่อผลลัพธ์ ≥ 2.5 เท่า) = ปิด", () => {
    const d = byName(extra({ id: "120200000000000011", name: "NEW · ทดลอง · VDO", budget: 100, spend: 400, leads: 2, frequency: 1.2 }))["NEW · ทดลอง · VDO"].decision;
    expect(d).toMatchObject({ action: "pause", budgetNext: 0 });
  });
  it("ใช้ ฿60 ไม่มีผลลัพธ์ (< 3 เท่า) / ฿100 ได้ 2 (ไม่ถึง 2.5 เท่า) = ยังรอข้อมูล", () => {
    expect(byName(extra({ id: "120200000000000012", name: "A", budget: 100, spend: 60, leads: 0, frequency: 1.2 })).A.decision.action).toBe("wait");
    expect(byName(extra({ id: "120200000000000013", name: "B", budget: 100, spend: 100, leads: 2, frequency: 1.2 })).B.decision.action).toBe("wait");
  });
});

/* รีวิวท้ายงาน: ทำซ้ำแคมเปญใน Meta แล้วตั้งชื่อเดียวกัน = 2 แคมเปญจริง · เดิมรวมเป็นแถวเดียว ค่าแอดรวมเทียบงบตัวเดียว */
describe("ชื่อซ้ำ id ต่างกัน", () => {
  it("แยกเป็น 2 แถว แต่ละแถวใช้งบและลิงก์ของตัวเอง · ชื่อมีเลขท้าย id กันสับสน", () => {
    const twin = { ...CAMPAIGNS[0], id: "120200000000000077", budget: 900 };
    const rows = run({ cards: [...cards, ...campaignCards(twin)], snapshots: [...snapshots, snapshot(twin)] });
    const vdo = rows.filter((r) => r.name.startsWith("NEW · หว่าน · VDO"));
    expect(vdo.map((r) => r.campaignId).sort()).toEqual([ID["NEW · หว่าน · VDO"], "120200000000000077"].sort());
    expect(Object.fromEntries(vdo.map((r) => [r.campaignId, r.decision.budgetNow]))).toEqual({ [ID["NEW · หว่าน · VDO"]]: 500, "120200000000000077": 900 });
    expect(vdo.map((r) => r.name).sort()).toEqual(["NEW · หว่าน · VDO (…0001)", "NEW · หว่าน · VDO (…0077)"]);
    expect(vdo.every((r) => Math.abs(r.spend - CAMPAIGNS[0].spend) < 0.01)).toBe(true);
  });
});

describe("latestBudgets", () => {
  it("แถวล่าสุดต่อแคมเปญ", () => {
    const old = { ...snapshots[0], daily_budget: 300, observed_at: "2026-12-01T00:00:00.000Z" };
    expect(latestBudgets([snapshots[0], old]).get(ID["NEW · หว่าน · VDO"]).daily_budget).toBe(500);
    expect(latestBudgets([old, snapshots[0]]).get(ID["NEW · หว่าน · VDO"]).daily_budget).toBe(500);
  });
});
