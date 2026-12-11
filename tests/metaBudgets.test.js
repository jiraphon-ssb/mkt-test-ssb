/* ตัวแปลงงบแคมเปญจาก Meta (แผน Optimize งาน 1) — pure ใช้ทั้ง ads-sync (Deno) และเว็บ */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { budgetChanged, buildAdsetLearningUrl, buildCampaignBudgetUrl, normalizeCampaignBudgets } from "../supabase/functions/_shared/metaBudgets.js";

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/meta-budgets/${name}.json`, import.meta.url), "utf8"));
const campaigns = fixture("campaigns").data;
const adsets = fixture("adsets").data;
const observedAt = "2026-12-11T01:12:00.000Z";
const rows = normalizeCampaignBudgets({ campaigns, adsets, observedAt });
const byId = (id) => rows.find((r) => r.campaign_id === id);

describe("normalizeCampaignBudgets", () => {
  it("แปลงหน่วยย่อย ÷ 100 · งบระดับแคมเปญ", () => {
    const vdo = byId("120200000000000001");
    expect(vdo.daily_budget).toBe(500);
    expect(vdo.lifetime_budget).toBeNull();
    expect(vdo.budget_remaining).toBe(15.59);
    expect(vdo.budget_level).toBe("campaign");
    expect(vdo.campaign_name).toBe("NEW · หว่าน · VDO");
    expect(vdo.observed_at).toBe(observedAt);
    expect(byId("120200000000000004").daily_budget).toBe(200);
  });

  it("งบตลอดแคมเปญ: lifetime + stop_time เก็บตามจริง daily = null", () => {
    const life = byId("120200000000000006");
    expect(life.lifetime_budget).toBe(10000);
    expect(life.daily_budget).toBeNull();
    expect(life.budget_remaining).toBe(4000);
    expect(life.stop_time).toBe("2026-12-21T00:00:00+0700");
    expect(life.budget_level).toBe("campaign");
  });

  it("ไม่มีงบทั้งสองแบบ = งบอยู่ที่ชุดโฆษณา", () => {
    const adset = byId("120200000000000005");
    expect(adset.budget_level).toBe("adset");
    expect(adset.daily_budget).toBeNull();
    expect(adset.lifetime_budget).toBeNull();
    expect(adset.status).toBe("PAUSED");
  });

  it("ความถี่ 7 วันมาจาก insights ของแคมเปญ · ไม่มี insights = null", () => {
    expect(byId("120200000000000002").frequency_7d).toBeCloseTo(4.97, 2);
    expect(byId("120200000000000002").reach_7d).toBe(3902);
    expect(byId("120200000000000006").frequency_7d).toBeNull();
    expect(byId("120200000000000006").reach_7d).toBeNull();
  });

  it("learning = มีชุดโฆษณาที่เปิดอยู่ status LEARNING", () => {
    expect(byId("120200000000000001").learning).toBe(true);
    expect(byId("120200000000000002").learning).toBe(false);   // SUCCESS
    expect(byId("120200000000000003").learning).toBe(false);   // ไม่มี learning_stage_info
    expect(byId("120200000000000004").learning).toBe(false);   // FAIL = learning limited ไม่ใช่กำลังเรียนรู้
    expect(normalizeCampaignBudgets({ campaigns, adsets: [{ campaign_id: "120200000000000002", effective_status: "PAUSED", learning_stage_info: { status: "LEARNING" } }], observedAt })
      .find((r) => r.campaign_id === "120200000000000002").learning).toBe(false);   // ชุดที่ปิดอยู่ไม่นับ
  });

  it("currencyOffset ใช้ตามบัญชี (สกุลที่ไม่มีหน่วยย่อย = 1)", () => {
    const [row] = normalizeCampaignBudgets({ campaigns: [{ id: "1", name: "x", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "500" }], adsets: [], currencyOffset: 1, observedAt });
    expect(row.daily_budget).toBe(500);
  });

  it("ค่าที่ไม่ใช่ตัวเลข / ติดลบ = null ไม่ใช่ NaN · แถวไม่มี id ถูกทิ้ง", () => {
    const out = normalizeCampaignBudgets({ campaigns: [{ id: "9", name: "x", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "abc", insights: { data: [{ frequency: "-1" }] } }, { name: "no id" }], adsets: [], observedAt });
    expect(out).toHaveLength(1);
    expect(out[0].daily_budget).toBeNull();
    expect(out[0].budget_level).toBe("adset");
    expect(out[0].frequency_7d).toBeNull();
  });
});

describe("budgetChanged", () => {
  const prev = byId("120200000000000001");
  it("ไม่มีของเก่า = true", () => expect(budgetChanged(null, prev)).toBe(true));
  it("งบเปลี่ยน = true", () => expect(budgetChanged(prev, { ...prev, daily_budget: 600 })).toBe(true));
  it("สถานะ/เรียนรู้เปลี่ยน = true", () => {
    expect(budgetChanged(prev, { ...prev, effective_status: "PAUSED" })).toBe(true);
    expect(budgetChanged(prev, { ...prev, learning: false })).toBe(true);
  });
  it("ความถี่/reach/งบคงเหลือ/เวลาเปลี่ยนอย่างเดียว = false", () =>
    expect(budgetChanged(prev, { ...prev, frequency_7d: 2, reach_7d: 1, budget_remaining: 1, observed_at: "2026-12-12T01:00:00.000Z" })).toBe(false));
});

describe("URL", () => {
  it("งบแคมเปญ: fields ครบ · กรองสถานะ · limit 200 · รับทั้ง act_ และตัวเลข", () => {
    for (const accountId of ["act_1033951690519268", "1033951690519268"]) {
      const url = new URL(buildCampaignBudgetUrl({ version: "v23.0", accountId }));
      expect(url.origin).toBe("https://graph.facebook.com");
      expect(url.pathname).toBe("/v23.0/act_1033951690519268/campaigns");
      expect(url.searchParams.get("fields")).toBe("id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time,insights.date_preset(last_7d){reach,frequency}");
      expect(JSON.parse(url.searchParams.get("effective_status"))).toEqual(["ACTIVE", "PAUSED"]);
      expect(url.searchParams.get("limit")).toBe("200");
    }
  });
  it("ชุดโฆษณา: fields สถานะเรียนรู้ · เฉพาะที่เปิดอยู่", () => {
    const url = new URL(buildAdsetLearningUrl({ version: "v23.0", accountId: "act_1" }));
    expect(url.pathname).toBe("/v23.0/act_1/adsets");
    expect(url.searchParams.get("fields")).toBe("campaign_id,effective_status,learning_stage_info");
    expect(JSON.parse(url.searchParams.get("effective_status"))).toEqual(["ACTIVE"]);
    expect(url.searchParams.get("limit")).toBe("200");
  });
  it("version ผิดรูป = GRAPH_VERSION_INVALID · accountId ผิด = ACCOUNT_ID_INVALID", () => {
    expect(() => buildCampaignBudgetUrl({ version: "23", accountId: "act_1" })).toThrow("GRAPH_VERSION_INVALID");
    expect(() => buildCampaignBudgetUrl({ version: "v23.0", accountId: "act_1/../x" })).toThrow("ACCOUNT_ID_INVALID");
    expect(() => buildAdsetLearningUrl({ version: "v23.0", accountId: "" })).toThrow("ACCOUNT_ID_INVALID");
  });
});
