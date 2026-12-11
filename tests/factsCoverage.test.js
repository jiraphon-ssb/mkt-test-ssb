/* โหลดข้อมูลค่าแอดเฉพาะช่วงที่หน้าใช้ (ตรวจการโหลด 10 ธ.ค. 69)
   เดิมทุกหน้าโหลดย้อน 200 วัน (29k แถว · 15 MB) ทั้งที่ "เดือนนี้" ใช้ 1,100 แถว
   สัญญาของ factsNeedFrom: ตัดข้อมูลที่เก่ากว่าวันนี้ทิ้ง แล้วโมเดลของทุกหน้าต้องได้ผล "เท่ากันทุกตัว" กับตอนมีข้อมูลครบ
   ถ้าเทสนี้แดง = ตัวเลขบนจอจะเพี้ยนเงียบๆ ตอนโหลดบางส่วน → ห้ามแก้เทสให้ผ่าน ต้องแก้ factsNeedFrom */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { factsNeedFrom, isoDay, PERIOD_PRESETS } from "../src/modules/marketing/adsScope.js";
import { factsToAdCards } from "../src/modules/marketing/ads/adsFacts.js";
import { buildOverviewModel } from "../src/modules/marketing/ads/overviewModel.js";
import { buildCampaignsModel } from "../src/modules/marketing/campaigns/campaignsModel.js";
import { creativeRowsFor } from "../src/modules/marketing/creatives/creativeRowsFor.js";

const TODAY = "2026-12-10";
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date(2026, 11, 10, 10, 0, 0)); });
afterAll(() => { vi.useRealTimers(); });

/* ---------- ข้อมูลสังเคราะห์ 200 วัน ---------- */
const days = (() => {
  const out = [];
  for (let d = new Date(2026, 4, 25); isoDay(d) <= TODAY; d.setDate(d.getDate() + 1)) out.push(isoDay(d));
  return out;
})();
const wave = (i, k) => ((i * 37 + k * 101) % 97) + 3;   // ตัวเลขคงที่ ไม่สุ่ม
const brands = [{ id: "b_td", name: "TEAMDEE" }, { id: "b_jd", name: "JK Design" }];
const connections = [
  { id: "c1", provider: "meta", brand_id: "b_td", status: "active", external_account_id: "act_1", currency: "THB", last_success_at: "2026-12-10T00:40:00Z" },
  { id: "c2", provider: "meta", brand_id: "b_jd", status: "active", external_account_id: "act_2", currency: "THB", last_success_at: "2026-12-10T00:40:00Z" },
];
const ADS = [
  // [connection, campaign, ad, ช่วงที่วิ่ง (รวมหัวท้าย), วัดยอดซื้อไหม]
  ["c1", "C1", "A1", [days[0], TODAY], true],
  ["c1", "C2", "A2", ["2026-11-20", TODAY], true],
  ["c1", "C3", "A3", ["2026-06-01", "2026-08-31"], true],     // หยุดไปนานแล้ว
  ["c1", "C1", "A4", ["2026-10-01", "2026-12-05"], true],
  ["c2", "D1", "B1", [days[0], TODAY], false],
  ["c2", "D2", "B2", ["2026-10-15", TODAY], false],
];
const facts = days.flatMap((day, i) => ADS.filter(([, , , [a, b]]) => day >= a && day <= b).map(([conn, camp, ad, , value], k) => ({
  connection_id: conn, fact_date: day, level: "ad", campaign_id: camp, campaign_name: `แคมเปญ ${camp}`, ad_group_id: `${camp}-g`, ad_group_name: `กลุ่ม ${camp}`,
  ad_id: ad, ad_name: `โฆษณา ${ad}`, spend: wave(i, k) * 10, reach: wave(i, k) * 90, impressions: wave(i, k) * 120, clicks: wave(i, k) * 3, link_clicks: wave(i, k) * 2,
  leads: wave(i, k) % 7, attributed_conversions: value ? wave(i, k) % 5 : null, attributed_value: value ? (wave(i, k) % 5) * 900 : null,
  attribution_window: "7d_click", import_batch_id: null,
})));
const sales = days.flatMap((day, i) => brands.map((b, k) => ({
  brand_id: b.id, fact_date: day, source: "crm", inquiries: wave(i, k) + 20, inquiry_filled: true, qualified_leads: wave(i, k) % 30, leads_new: wave(i, k) % 20,
  deposits: wave(i, k) % 9, deposit_value: wave(i, k) * 100, orders: wave(i, k) % 6, orders_new: wave(i, k) % 4, gross_revenue: wave(i, k) * 1500,
  revenue_new: wave(i, k) * 700, refunds: 0, cash_received: wave(i, k) * 1200, cancelled: 0, cancelled_value: 0,
})));

const adsFrom = (from) => {
  const f = facts.filter((r) => r.fact_date >= from);
  return {
    cards: factsToAdCards(f, connections, { today: TODAY }), source: "meta_pilot", mockFallback: false,
    sales: sales.filter((r) => r.fact_date >= from), salesGoals: [],
    pilot: { status: "ready", summary: { lastSuccessAt: "2026-12-10T00:40:00Z" } },
  };
};
const full = adsFrom(days[0]);
const data = { brands, settings: {}, cards: [] };
const common = { data, inBrandScope: () => true, brandFilter: "all" };

const CASES = [
  ...PERIOD_PRESETS.flatMap(([period]) => ["previous", "lastMonth"].map((compare) => ({ period, compare }))),
  { period: "custom", from: "2026-11-15", to: "2026-11-30", compare: "previous" },
  { period: "custom", from: "2026-09-01", to: "2026-09-30", compare: "lastMonth" },
];
const filtersOf = (c) => ({ from: null, to: null, channel: "all", basis: "total", brand: "all", ...c });
const same = (a, b) => expect(JSON.parse(JSON.stringify(b))).toEqual(JSON.parse(JSON.stringify(a)));

describe("factsNeedFrom — วันแรกที่หน้าต้องใช้", () => {
  it("เดือนนี้ = ต้นเดือนก่อน (เทียบวันเดียวกันเดือนก่อน) · ไม่ใช่ 200 วัน", () => {
    expect(factsNeedFrom(filtersOf({ period: "mtd", compare: "previous" }), TODAY)).toBe("2026-11-01");
  });
  it("30 วัน เทียบช่วงก่อน = ย้อน 60 วันขึ้นไป", () => {
    expect(factsNeedFrom(filtersOf({ period: "30d", compare: "previous" }), TODAY) <= "2026-10-11").toBe(true);
  });
  it("ช่วงกำหนดเองย้อนไปไกล = ใช้ช่วงนั้นและช่วงเทียบ", () => {
    expect(factsNeedFrom(filtersOf({ period: "custom", from: "2026-09-01", to: "2026-09-30", compare: "lastMonth" }), TODAY)).toBe("2026-08-01");
  });
});

describe.each(CASES)("โหลดบางส่วนแล้วตัวเลขต้องเท่าโหลดครบ: %o", (c) => {
  const filters = filtersOf(c);
  const part = adsFrom(factsNeedFrom(filters, TODAY));
  it("ภาพรวม", () => {
    const a = buildOverviewModel({ ...common, ads: full, filters }), b = buildOverviewModel({ ...common, ads: part, filters });
    /* scoped/scopedAll = การ์ดดิบทั้งหมดที่โหลดมา (สั้นลงตามที่โหลด) — กราฟแนวโน้ม (WorkspaceTrends) อ่านเฉพาะช่วง range/before
       จึงเทียบเฉพาะการ์ดในสองช่วงนั้น ส่วนค่าอื่นทุกตัวต้องเท่ากันทั้งหมด */
    const { scoped: sa, scopedAll: aa, ...restA } = a, { scoped: sb, scopedAll: ab, ...restB } = b;
    same(restA, restB);
    const lo = [a.range.start, a.before?.start].filter(Boolean).sort()[0];
    const used = (list) => list.filter((c) => c.metrics?.measured_at >= lo && c.metrics.measured_at < a.range.end).map((c) => c.id).sort();
    expect(used(sb)).toEqual(used(sa));
    expect(used(ab)).toEqual(used(aa));
  });
  it("แคมเปญ", () => {
    const a = buildCampaignsModel({ ...common, ads: full, filters, todayLocal: TODAY }), b = buildCampaignsModel({ ...common, ads: part, filters, todayLocal: TODAY });
    /* cards = การ์ดที่โหลดมา (หน้าเจาะ 3 ชั้นใช้ · สเปก 2026-12-11) — สั้นลงตามที่โหลด จึงเทียบเฉพาะการ์ดในช่วง + ช่วงเทียบ
       ค่าอื่นทุกตัวต้องเท่ากัน · งบ Meta ต่อแถวต้องเท่ากัน */
    const { cards: ca, ...restA } = a, { cards: cb, ...restB } = b;
    same(restA, restB);
    const lo = [a.range.start, a.prevRange?.start].filter(Boolean).sort()[0];
    const used = (list) => list.filter((c) => c.metrics?.measured_at >= lo && c.metrics.measured_at < a.range.end).map((c) => c.id).sort();
    expect(used(cb)).toEqual(used(ca));
    expect(b.rows.map((r) => b.budgetFor(r))).toEqual(a.rows.map((r) => a.budgetFor(r)));
  });
  it("Creative", () => {
    const rows = (ads) => creativeRowsFor({ ...common, ads, period: filters.period, from: filters.from, to: filters.to, today: TODAY }).all;
    same(rows(full), rows(part));
  });
});
