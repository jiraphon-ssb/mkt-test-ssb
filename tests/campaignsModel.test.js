/* model หน้าแคมเปญ (สเปก 2026-09-26 campaign-page-audience): มุมกลุ่มเป้าหมาย · ตัวกรองสถานะใช้ตัวอ่านเดียวกับแถว · สถานะโหลด */
import { describe, expect, it } from "vitest";
import { buildCampaignsModel } from "../src/modules/marketing/campaigns/campaignsModel.js";

const card = (id, campaign, adGroup, spend, leads) => ({
  id, track: "project", status: "measured", archived: true, brand_id: "b_jk", campaign, creative: `ชิ้น ${id}`, ad_group: adGroup,
  source: "meta", ad_platform: "Meta Ads", brief: { channels: ["Meta Ads"], publish_at: null },
  metrics: { spend, leads, revenue: 0, impressions: 10_000, clicks: 100, reach: 5_000, measured_at: "2026-09-10T09:00:00.000Z" },
});
const cards = [
  card("a", "JD1 | หว่าน | VDO | เปิด", "หว่าน | 30-55", 3000, 60),
  card("b", "JD1 | หว่าน | PIC | CLS", "หว่าน | 30-55", 2000, 20),
  card("c", "JD1 | RE | VDO | เปิด", "RETARGET", 4000, 10),
];
const build = (filters = {}, ads = {}) => buildCampaignsModel({
  data: { brands: [{ id: "b_jk", name: "JK Design" }], settings: {}, ad_budgets: [] },
  ads: { cards, source: "mock", mockFallback: false, sales: [], salesGoals: [], pilot: { status: "ready" }, ...ads },
  inBrandScope: () => true, brandFilter: "all", todayLocal: "2026-09-26",
  filters: { period: "custom", from: "2026-09-01", to: "2026-09-26", compare: "none", channel: "all", brand: "all", status: "all", q: "", ...filters },
});

describe("buildCampaignsModel — สถานะ / ค้นหา / โหลด", () => {
  it("เก็บค่าแอดที่ไม่แยกแคมเปญให้ยอดรวม แต่ไม่นับเป็นแคมเปญ", () => {
    const file = { ...card("file", null, null, 1234, null), account_level: true };
    const result = build({}, { cards: [...cards, file] });
    expect(result.cards.some((c) => c.account_level)).toBe(true);
    expect(result.rows.map((r) => r.key)).toEqual(build().rows.map((r) => r.key));
  });
  /* อาร์ต 9 ธ.ค. 69 "ลบกลุ่มเป้าหมายออก" — model ไม่คำนวณมุมนี้แล้ว */
  it("ไม่มีแถวกลุ่มเป้าหมายใน model", () => {
    expect(build()).not.toHaveProperty("audiences");
  });
  it("ตัวกรองสถานะใช้สถานะเดียวกับที่ขึ้นในแถว (รวมแบบตามชื่อ) · กลุ่มเป้าหมายตามแคมเปญที่ผ่านตัวกรอง", () => {
    const v = build({ status: "paused" });
    expect(v.rows.map((r) => r.name)).toEqual(["JD1 | หว่าน | PIC | CLS"]);
    expect(v.statuses).toEqual(["active", "paused"]);
  });
  it("ค้นหาชื่อแคมเปญ", () => {
    const v = build({ q: "RE |" });
    expect(v.rows).toHaveLength(1);
  });
  /* ชุด A ข้อ 2: ปุ่ม "คิดจาก ยอดใหม่/ยอดรวม" อยู่หน้าภาพรวม แต่ค่าติดข้ามหน้ามาทาง URL/session — หน้าแคมเปญไม่มีปุ่มนี้ จึงต้องไม่รับ */
  it("เลือกคิดจากยอดใหม่มาจากหน้าอื่น → หน้าแคมเปญไม่เปลี่ยน (ไม่กลายเป็นรอข้อมูลทั้งหน้า)", () => {
    const total = build();
    const fromNew = build({ basis: "new" });
    expect(fromNew.rows.map((r) => [r.name, r.revenue, r.complete, r.decision.tag])).toEqual(total.rows.map((r) => [r.name, r.revenue, r.complete, r.decision.tag]));
  });
  it("ชุด A ข้อ 5: ข้อมูลจริงโหลดพัง = loadError", () => {
    expect(build({}, { source: "meta_pilot", pilot: { status: "error" }, cards: [] }).loadError).toBe(true);
    expect(build().loadError).toBe(false);
  });
  it("ข้อมูลจริงกำลังโหลด = loading", () => {
    expect(build({}, { source: "meta_pilot", pilot: { status: "loading" }, cards: [] }).loading).toBe(true);
    expect(build().loading).toBe(false);
  });
});

/* ทดสอบละเอียด 27 ก.ย.: แคมเปญที่โฆษณาปิดหมด (idle "ไม่มีโฆษณาเปิด") ขึ้นจุดปิดในแถว แต่ตัวกรอง "ปิดอยู่" หาไม่เจอ */
import { deliveryFilterKey } from "../src/modules/marketing/campaigns/campaignsModel.js";
describe("ตัวกรองสถานะ: ไม่มีโฆษณาเปิด = ปิดอยู่", () => {
  it("โฆษณาปิดหมด → กรองด้วย paused · มีตัวเปิด → active", () => {
    expect(deliveryFilterKey({ creatives: [{ asset: { status: "PAUSED" } }, { asset: { status: "PAUSED" } }] })).toBe("paused");
    expect(deliveryFilterKey({ creatives: [{ asset: { status: "ACTIVE" } }] })).toBe("active");
  });
});

/* เกณฑ์ Optimize ที่บันทึกในแท็บกฎ (11 ธ.ค.) — หน้าแคมเปญใช้ชุดเดียวกับหน้า Optimize ไม่งั้นสองหน้าตัดสินขัดกัน */
describe("buildCampaignsModel — เกณฑ์ Optimize ที่บันทึกไว้", () => {
  it("ตั้งเกณฑ์ลด/ปิดให้หลวมขึ้น = แคมเปญแพง 4 เท่าไม่ถูกตัดสินแบบเดิม", () => {
    const days = [10, 11, 12, 13, 14].map((d) => `2026-09-${d}T09:00:00.000Z`);
    const spread = cards.flatMap((c) => days.map((at, i) => ({ ...c, id: `${c.id}${i}`, metrics: { ...c.metrics, spend: c.metrics.spend / 5, leads: c.metrics.leads / 5, measured_at: at } })));
    const tagOf = (optimizeRules) => buildCampaignsModel({
      data: { brands: [{ id: "b_jk", name: "JK Design" }], settings: { ads_control: { optimizeRules } }, ad_budgets: [] },
      ads: { cards: spread, source: "mock", mockFallback: false, sales: [], salesGoals: [], pilot: { status: "ready" } },
      inBrandScope: () => true, brandFilter: "all", todayLocal: "2026-09-26",
      filters: { period: "custom", from: "2026-09-01", to: "2026-09-26", compare: "none", channel: "all", brand: "all", status: "all", q: "" },
    }).rows.find((r) => r.name === "JD1 | RE | VDO | เปิด").decision;
    const strict = tagOf(undefined), loose = tagOf({ decreaseAbove: 4.5, pauseAbove: 6 });
    expect(strict.tag).not.toBe("wait");
    expect([loose.tag, loose.why]).not.toEqual([strict.tag, strict.why]);
  });
});

/* แผงแคมเปญเปิดดูชิ้นงานด้วยไม้บรรทัดชุดเดียวกับหน้า Optimize — ใช้เกณฑ์ที่ทีมตั้ง ไม่ใช่ค่าเริ่ม */
it("model ส่งเกณฑ์ Optimize ที่ทีมตั้งออกมาให้แผง", () => {
  expect(build().rules).toMatchObject({ increaseBelow: 0.7, decreaseAbove: 1.5, pauseAbove: 2.5 });
});

/* หน้าแคมเปญเจาะ 3 ชั้น (สเปก 2026-12-11-campaign-drilldown): model ส่งการ์ด ช่วงเทียบ และงบ Meta ล่าสุดให้หน้าชั้น */
describe("buildCampaignsModel — ข้อมูลของหน้าชั้น", () => {
  it("ข้อมูลตัวอย่าง: มีการ์ด · budgetFor ได้งบรายวันจำลอง", () => {
    const v = build();
    expect(v.cards.length).toBe(3);
    expect(v.budgetFor(v.rows[0])?.daily_budget).toBeGreaterThan(0);
    expect(v).toHaveProperty("prevRange");
  });
  it("ข้อมูลจริงไม่มี metaBudgets = budgetFor คืน null (ไม่เดา)", () => {
    const v = build({}, { source: "meta_pilot", pilot: { status: "ready", summary: {} } });
    expect(v.budgetFor(v.rows[0])).toBeNull();
  });
  it("ข้อมูลจริง: จับคู่งบด้วย campaign_id ของการ์ด · ใช้ snapshot ล่าสุด", () => {
    const withId = cards.map((c) => ({ ...c, campaign_id: c.id === "c" ? "777" : "888" }));
    const v = build({}, { cards: withId, source: "meta_pilot", pilot: { status: "ready", summary: {} },
      metaBudgets: [{ campaign_id: "777", daily_budget: 500, observed_at: "2026-09-25T01:00:00Z" }, { campaign_id: "777", daily_budget: 900, observed_at: "2026-09-26T01:00:00Z" }] });
    expect(v.budgetFor(v.rows.find((r) => r.name === "JD1 | RE | VDO | เปิด"))?.daily_budget).toBe(900);
  });
  it("แยกทั้งยอดและงบตามบัญชี แม้ชื่อและ Campaign ID ตรงกัน", () => {
    const accounts = ["A", "B"];
    const v = build({}, {
      source: "meta_pilot",
      cards: accounts.map((connection_id, i) => ({
        ...cards[i], campaign: "Same", campaign_id: "11", connection_id,
      })),
      metaBudgets: accounts.map((connection_id, i) => ({
        connection_id, campaign_id: "11", daily_budget: i ? 310 : 60, observed_at: "2026-09-26T01:00:00Z",
      })),
    });
    expect(v.rows.map((row) => [row.spend, v.budgetFor(row)?.daily_budget])).toEqual([[3000, 60], [2000, 310]]);
  });
});
