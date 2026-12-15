import { describe, expect, it } from "vitest";
import { buildCampaignInventory, filterInventory, findInventoryNode, reportForNode } from "../src/modules/marketing/campaigns/campaignExplorer.js";
import { explorerSettings } from "../src/modules/marketing/campaigns/campaignSettingsModel.js";
import { campaignNameKey, campaignRows } from "../src/modules/marketing/adsCampaigns.js";
const card = (id, extra = {}) => ({ id, brand_id: "b1", campaign: "Test | & /", ad_group: "ชุด A", ad_group_id: "s1", ad_id: id, creative: `แอด ${id}`, brief: {}, track: "project", status: "measured", ad_platform: "Meta Ads", metrics: { spend: 100, leads: 2, impressions: 1000, reach: 500, measured_at: "2026-12-05T12:00:00Z" }, ...extra });
const inventory = (cards) => buildCampaignInventory(cards, { brands: [{ id: "b1", name: "Brand A" }, { id: "b2", name: "Brand B" }] });
const range = { start: "2026-12-01T00:00:00Z", end: "2026-12-12T00:00:00Z" };
const fields = (settings) => Object.fromEntries(settings.groups.flatMap(g => g.items));

describe("campaign settings inventory", () => {
  it.each(["connection_id", "account_id"])("separates ID-less ads by %s and resolves only unambiguous old names", (field) => {
    const one = card("a1", { [field]: "one" });
    const two = card("a2", { [field]: "two" });
    const next = card("a3", { [field]: "one" });
    const old = campaignNameKey(one);
    const inv = inventory([one, two, next]);
    expect(inv.roots).toHaveLength(2);
    expect(findInventoryNode(inv, { c: old })).toBeNull();
    expect(findInventoryNode(inventory([one]), { c: old }).cards).toEqual([one]);
    const first = inv.roots.find((root) => root.cards.includes(one));
    expect(reportForNode(first, range, null).spend).toBe(200);
    expect(findInventoryNode(inv, { c: first.c, s: "s1", a: "a2" })).toBeNull();
    expect(campaignRows([one, two, next], range, { today: "2026-12-11" }).map((r) => r.spend)).toEqual([200, 100]);
  });
  it("does not fold a known campaign and a file total into one named row or create an ad from an account placeholder", () => {
    const common = { connection_id: "A", account_id: "123" };
    const total = card("file", { ...common, account_level: true, ad_id: "__account__" });
    const real = card("ad", { ...common, campaign_id: "11" });
    const inv = inventory([total, real]);
    expect(inv.roots).toHaveLength(1);
    expect(inv.roots[0].cards).toEqual([real]);
    expect(inv.accountCards).toEqual([total]);
    expect([...inv.index.values()].some(node => node.cards.includes(total))).toBe(false);
    expect(findInventoryNode(inv, { c: campaignNameKey(total) })).toBeNull();
  });
  it("ไม่เอางานคอนเทนต์หรือ phantom มาเป็นแคมเปญ และใช้สถานะแคมเปญจาก snapshot เมื่อมี", () => {
    const cards = [card("a1", { campaign_id: "meta-c" }), card("a2", { track: "content" }), card("hist_a3")];
    const v = buildCampaignInventory(cards, { campaignBudgets: new Map([["meta-c", { effective_status: "ACTIVE" }]]) });
    expect(v.roots).toHaveLength(1);
    expect(v.roots[0].cards).toHaveLength(1);
    expect(v.roots[0].status.on).toBe(true);
  });
  it("ชื่อซ้ำข้ามแบรนด์และแอดชื่อซ้ำข้ามชุดไม่ชนกัน", () => {
    const v = inventory([card("a1"), card("a2", { ad_group_id: "s2" }), card("a1", { brand_id: "b2" })]);
    expect(v.roots).toHaveLength(2);
    expect(v.index.size).toBe(8);
    expect(new Set([...v.index.keys()]).size).toBe(8);
  });
  it("ไม่มีชุด = แอดอยู่ใต้แคมเปญโดยตรง · ข้อมูลระบุชุดไม่ครบมีแถวรองรับ", () => {
    const direct = inventory([card("a1", { ad_group: "", ad_group_id: "" })]);
    expect(direct.roots[0].children[0].kind).toBe("ad");
    const mixed = inventory([card("a1"), card("a2", { ad_group: "", ad_group_id: "" })]);
    expect(mixed.roots[0].children.map(n => n.name)).toContain("ไม่ระบุชุดโฆษณา");
    expect(reportForNode(mixed.roots[0], range, null).spend).toBe(200);
    expect(mixed.roots[0].children.reduce((n, s) => n + reportForNode(s, range, null).spend, 0)).toBe(200);
  });
  it("ค้นชื่อแอด/ID เจอต้นทาง · ค้นแคมเปญเห็นลูกทั้งหมด", () => {
    const v = inventory([card("a1"), card("a2")]);
    const matched = filterInventory(v.roots, "a2");
    expect(matched).toHaveLength(1);
    expect(matched[0].children[0].children.map(n => n.a)).toEqual(["a2"]);
    expect(filterInventory(v.roots, "Test")[0].children[0].children).toHaveLength(2);
    expect(filterInventory(v.roots, "nothing")).toEqual([]);
  });
  it("งบ/การตั้งค่ายังมีแม้ช่วงรายงานไม่มีตัวเลข", () => {
    const v = inventory([card("a1")]);
    expect(v.roots[0].children).toHaveLength(1);
    expect(reportForNode(v.roots[0], { start: "2026-12-10T00:00:00Z", end: "2026-12-12T00:00:00Z" }, null)).toBeNull();
  });
  it("เคารพ selectedBrand และลิงก์ c/a ที่ระบุตัวได้แน่นอน", () => {
    const v = buildCampaignInventory([card("a1"), card("a2", { brand_id: "b2" })], { selectedBrand: "b1" });
    expect(v.roots).toHaveLength(1);
    expect(findInventoryNode(v, { c: v.roots[0].c, a: "a1" }).name).toBe("แอด a1");
    expect(findInventoryNode(v, { c: "missing" })).toBeNull();
  });
  it("ใช้ครีเอทีฟล่าสุด ไม่เอาข้อความเก่ากลับมาเมื่อค่าล่าสุดว่าง", () => {
    const old = { provider: "meta", media: [], adId: "a1", status: "ACTIVE", statusAt: "2026-12-04T00:00:00Z", copy: { primaryText: "เก่า" } };
    const recent = { ...old, status: "PAUSED", statusAt: "2026-12-06T00:00:00Z", copy: { primaryText: null } };
    const v = inventory([card("a1", { creative_data: old }), card("a1", { creative_data: recent })]);
    const ad = v.roots[0].children[0].children[0];
    expect(ad.asset.copy.primaryText).toBeNull();
    expect(ad.status.on).toBe(false);
    expect(v.roots[0].status.label).toBe("ไม่มีโฆษณาใช้งาน");
  });
  it("ไม่มีสถานะบางตัว = ไม่สรุปว่าปิดทั้งชุด", () => {
    const v = inventory([card("a1", { creative_data: { provider: "meta", media: [], adId: "a1", status: "PAUSED" } }), card("a2")]);
    expect(v.roots[0].status.on).toBeNull();
    expect(filterInventory(v.roots, "", "paused")[0].children[0].children).toHaveLength(1);
  });
});

describe("การตั้งค่าจากหลักฐาน", () => {
  it("CBO บอกงบร่วมและมีทางไปแคมเปญ · ABO ไม่คัดลอกงบแคมเปญมาเป็นงบชุด", () => {
    const set = inventory([card("a1")]).roots[0].children[0];
    const cbo = fields(explorerSettings(set, { budget_level: "campaign", daily_budget: 600 }));
    expect(cbo["งบแคมเปญ"]).toContain("600");
    expect(cbo["ต้นทางงบ"].node).toBe(set.campaign);
    const abo = fields(explorerSettings(set, { budget_level: "adset", daily_budget: 600 }));
    expect(abo["งบเฉพาะชุด"]).toBeNull();
    expect(abo["งบแคมเปญ"]).toBeUndefined();
  });
  it("ไม่เดากลุ่มเป้าหมาย/ตำแหน่ง/วันจบ/เพจจากชื่อหรือแบรนด์", () => {
    const root = inventory([card("a1")]).roots[0];
    expect(fields(explorerSettings(root, null))["วันสิ้นสุด"]).toBeNull();
    const setFields = fields(explorerSettings(root.children[0], null));
    expect(setFields["พื้นที่"]).toBeNull();
    expect(setFields["ตำแหน่งที่แสดง"]).toBeNull();
    expect(fields(explorerSettings(root.children[0].children[0], null))["เพจ Facebook"]).toBeNull();
  });
  it("แอดแสดงข้อความและปลายทางจริง พร้อมกรอง URL ที่ไม่ปลอดภัย", () => {
    const v = inventory([card("a1", { creative_data: { provider: "meta", media: [], adId: "a1", format: "image", copy: { primaryText: "ข้อความจริง", callToAction: "MESSAGE_PAGE" }, destinationUrl: "javascript:alert(1)" } })]);
    const f = fields(explorerSettings(v.roots[0].children[0].children[0], null));
    expect(f["ข้อความโฆษณา"]).toBe("ข้อความจริง");
    expect(f["ปุ่มโฆษณา"]).toBe("ส่งข้อความ");
    expect(f["ลิงก์ปลายทาง"]).toBeNull();
  });
});

describe("รายงานไม่แทนข้อมูลขาดด้วยศูนย์", () => {
  it("ผลลัพธ์ขาดหนึ่งวันไม่สรุปยอด/ต้นทุน และรายวันยังรักษาวันที่รู้", () => {
    const known = card("a1");
    const missing = card("a1", { metrics: { ...known.metrics, leads: null, measured_at: "2026-12-06T12:00:00Z" } });
    const root = inventory([known, missing]).roots[0];
    const report = reportForNode(root, range, null);
    expect(report.spend).toBe(200);
    expect(report.leads).toBeNull(); expect(report.cpl).toBeNull();
    expect(report.complete).toBe(false);
    expect(report.series.leads[report.series.days.indexOf("2026-12-05")]).toBe(2);
    expect(report.series.leads[report.series.days.indexOf("2026-12-06")]).toBeNull();
  });
  it("ค่าแอดขาดไม่แสดงต้นทุนหรือ ROAS ที่คำนวณจากยอดบางส่วน", () => {
    const c = card("a1"); c.metrics.spend = null;
    const report = reportForNode(inventory([c]).roots[0], range, null);
    expect(report.spend).toBeNull(); expect(report.cpl).toBeNull(); expect(report.roas).toBeNull();
    expect(report.leads).toBe(2);
  });
  it("ชื่อเหตุการณ์ pixel ไม่หายเมื่อดูระดับ Ad group และ Ad", () => {
    const root = inventory([card("a1", { ad_platform: "ChatGPT Ads", result_label: "กด LINE" })]).roots[0];
    expect(reportForNode(root.children[0], range, null).resultLabel).toBe("กด LINE");
    expect(reportForNode(root.children[0].children[0], range, null).resultLabel).toBe("กด LINE");
  });
});

describe("คำสถานะในป๊อปอัปตั้งค่าตรงกับตาราง (12 ธ.ค.)", () => {
  it("สถานะจาก Meta แปลเป็นคำเดียวกับตาราง", async () => {
    const { printable } = await import("../src/modules/marketing/campaigns/campaignProfiles.js");
    expect(printable("status", "ACTIVE")).toBe("ใช้งาน");
    expect(printable("effective_status", "PAUSED")).toBe("หยุดชั่วคราว");
    expect(printable("effective_status", "CAMPAIGN_PAUSED")).toBe("หยุดที่แคมเปญ");
    expect(printable("objective", "ACTIVE")).toBe("ACTIVE");
  });
});
