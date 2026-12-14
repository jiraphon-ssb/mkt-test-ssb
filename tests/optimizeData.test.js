/* งบจำลองโหมดตัวอย่าง (แผนงาน 6) — หน้า Optimize ต้องมีอะไรให้ดูในโหมดตัวอย่าง แต่ห้ามปนกับข้อมูลจริง */
import { describe, expect, it } from "vitest";
import { demoMetaBudgets } from "../src/modules/marketing/optimize/demoBudgets.js";
import { optimizeRows } from "../src/modules/marketing/optimize/optimizeModel.js";
import { campaignKeyOf } from "../src/modules/marketing/adsCampaigns.js";
import { buildOptimizeModel } from "../src/modules/marketing/optimize/optimizePageModel.js";
import { BRANDS, DATA_THROUGH, RANGE, TODAY, cards } from "./fixtures/optimizeJk1.js";

const demoCards = cards.map(({ campaign_id: _id, account_id: _a, ...c }) => c);   // ข้อมูลตัวอย่างไม่มี campaign_id

describe("demoMetaBudgets", () => {
  const budgets = demoMetaBudgets(demoCards, RANGE, TODAY);

  it("ทุกแคมเปญ Meta มีงบ · งบ ≥ ค่าแอดเฉลี่ย/วัน · ไม่มี campaign_id = ใช้คีย์แถว", () => {
    expect(budgets).toHaveLength(4);
    const keys = new Set(demoCards.map(campaignKeyOf));
    for (const b of budgets) {
      expect(keys.has(b.campaign_id)).toBe(true);
      expect(b.budget_level).toBe("campaign");
      expect(b.effective_status).toBe("ACTIVE");
      const spendPerDay = demoCards.filter((c) => campaignKeyOf(c) === b.campaign_id).reduce((n, c) => n + c.metrics.spend, 0) / 7;
      expect(b.daily_budget).toBeGreaterThanOrEqual(spendPerDay);
      expect(b.daily_budget % 10).toBe(0);
    }
  });

  it("หน้า Optimize ใช้งบจำลองได้ครบ ไม่มี 'ยังไม่มีงบจาก Meta'", () => {
    const rows = optimizeRows(demoCards, RANGE, { brands: BRANDS, snapshots: budgets, today: TODAY, dataThrough: DATA_THROUGH, roasFromMeta: false });
    expect(rows.every((r) => r.decision.action !== "nobudget")).toBe(true);
  });

  it("ไม่ใช่ Meta / ไม่มีค่าแอด = ไม่สร้างงบ", () => {
    const google = demoCards.map((c) => ({ ...c, ad_platform: "Google Ads", brief: { channels: ["Google Ads"] } }));
    expect(demoMetaBudgets(google, RANGE, TODAY)).toEqual([]);
    expect(demoMetaBudgets([], RANGE, TODAY)).toEqual([]);
  });
});

/* หน้าตาใหม่: แถวมีเส้นแนวโน้มต้นทุน 7 วัน + หัวหน้ามีสะพานงบ — ข้อมูลตัวอย่าง (ไม่มี campaign_id) ต้องได้ด้วย */
describe("buildOptimizeModel — แนวโน้ม + สะพานงบ", () => {
  const model = (c) => buildOptimizeModel({ data: { brands: BRANDS, settings: {} }, ads: { source: "mock", cards: c }, todayLocal: TODAY });
  it("ข้อมูลตัวอย่าง: ทุกแถวมีจุดต้นทุน 7 วัน (จับคู่ด้วยคีย์แถว)", () => {
    const m = model(demoCards);
    expect(m.rows.length).toBe(4);
    expect(m.rows.every((r) => r.trend?.points.length === 7)).toBe(true);
    expect(m.rows[0].trend.points.map((p) => p.day)).toEqual(["04","05","06","07","08","09","10"].map((d) => "2026-12-" + d));
  });
  it("คืน bridge จากคำตัดสินของแถว (ไม่มีอะไรต้องปรับ = null)", () => {
    const m = model(demoCards);
    expect("bridge" in m).toBe(true);
  });
});
