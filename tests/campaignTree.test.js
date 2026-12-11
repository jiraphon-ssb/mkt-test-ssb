/* หน้าแคมเปญเจาะ 3 ชั้น (สเปก 2026-12-11-campaign-drilldown) — แตกการ์ดของแคมเปญเป็นชุดโฆษณา → แอด
   กติกาหลัก: ยอดแต่ละชั้นบวกกันได้เท่าชั้นบนเสมอ · ค่าที่ไม่มีไม่เดา · ไม่มีคำตัดสิน */
import { describe, expect, it } from "vitest";
import { campaignKeyOf } from "../src/modules/marketing/adsCampaigns.js";
import {
  ADSET_SETTING_GROUPS, NO_AD, NO_ADSET, adKeyOf, adNameOf, adsetKeyOf, campaignSettings, campaignTree, flatAds, flatAdsets, levelLabel, moneyMap, nodeRows,
} from "../src/modules/marketing/campaigns/campaignTree.js";

const RANGE = { start: "2026-07-01T00:00:00.000Z", end: "2026-07-16T00:00:00.000Z" };
const PREV = { start: "2026-06-16T00:00:00.000Z", end: "2026-07-01T00:00:00.000Z" };
const card = (id, day, over = {}, metrics = {}) => ({
  id, track: "project", status: "measured", brand_id: "b_td", archived: true,
  campaign: "Always-on", creative: "ชิ้น A",
  brief: { channels: ["Facebook"], publish_at: null },
  ...over,
  metrics: { spend: 1000, leads: 4, revenue: 3000, impressions: 20_000, clicks: 300, link_clicks: 200, reach: 10_000,
    measured_at: `2026-07-${String(day).padStart(2, "0")}T09:00:00.000Z`, ...metrics },
});
const cards = [
  card("1", 3, { ad_group: "ชุด A", ad_id: "11", creative: "วิดีโอ" }, { spend: 1000, leads: 10 }),
  card("2", 4, { ad_group: "ชุด A", ad_id: "12", creative: "ภาพนิ่ง" }, { spend: 3000, leads: 10 }),
  card("3", 5, { ad_group: "ชุด B", ad_id: "21", creative: "วิดีโอ" }, { spend: 500, leads: 5 }),
  card("4", 6, { ad_group: "ชุด B", ad_id: "22", creative: "วิดีโอ" }, { spend: 500, leads: 0 }),
  card("5", 7, { ad_group: null, ad_id: "", creative: null }, { spend: 200, leads: 0 }),
  card("p", 20, { ad_group: "ชุด A", ad_id: "11", creative: "วิดีโอ" }, { spend: 800, leads: 8, measured_at: "2026-06-20T09:00:00.000Z" }),
];
const sum = (rows, k) => rows.reduce((n, r) => n + (r[k] ?? 0), 0);

describe("campaignTree", () => {
  const t = campaignTree(cards, RANGE, PREV);

  it("ผลรวมชุด = ผลรวมแคมเปญ (ไม่นับช่วงเทียบ)", () => {
    expect(sum(t.adsets, "spend")).toBe(5200);
    expect(sum(t.adsets, "leads")).toBe(25);
    expect(sum(t.ads, "spend")).toBe(5200);
  });

  it("ค่าแอดที่ไม่ระบุชุดอยู่ในแถว ไม่ระบุชุดโฆษณา · ไม่ระบุแอดอยู่ในแถว ไม่ระบุแอด", () => {
    expect(t.adsets.find((r) => r.name === NO_ADSET)?.spend).toBe(200);
    expect(t.ads.find((r) => r.name === NO_AD)?.spend).toBe(200);
  });

  it("เรียงค่าแอดมากก่อน · share = ค่าแอด ÷ ค่าแอดรวม", () => {
    expect(t.adsets.map((r) => r.name)).toEqual(["ชุด A", "ชุด B", NO_ADSET]);
    expect(t.adsets[0].share).toBeCloseTo(4000 / 5200, 6);
  });

  it("แคมเปญไม่มี ad_group เลย = hasAdsets false", () => {
    expect(t.hasAdsets).toBe(true);
    expect(campaignTree(cards.map((c) => ({ ...c, ad_group: null })), RANGE, PREV).hasAdsets).toBe(false);
  });

  it("แอดแยกตาม ad_id แม้ชื่อซ้ำ", () => {
    const b = t.adsets.find((r) => r.name === "ชุด B");
    const ads = nodeRows(b.cards, RANGE, PREV, adKeyOf, adNameOf);
    expect(ads).toHaveLength(2);
    expect(ads.every((r) => r.name === "วิดีโอ")).toBe(true);
  });

  it("delta เทียบช่วงก่อน · ต้นทุนต่อแชทไม่มีผลลัพธ์ = null", () => {
    const vid = t.ads.find((r) => r.key === "11");
    expect(vid.delta.spend).toBeCloseTo(25, 6);   // 800 → 1000
    expect(t.ads.find((r) => r.key === "22").cpl).toBeNull();
    expect(vid.series.days.length).toBe(15);
  });

  it("คีย์: id ก่อนชื่อ", () => {
    expect(adsetKeyOf({ ad_group_id: "99", ad_group: "ชุด" })).toBe("99");
    expect(adsetKeyOf({ ad_group: "ชุด" })).toBe("ชุด");
    expect(adsetKeyOf({})).toBe(NO_ADSET);
    expect(adKeyOf({ ad_id: "", creative: "ภาพ" })).toBe("ภาพ");
  });
});

describe("moneyMap", () => {
  it("ช่องรวมกัน = ชุด · tone ตามต้นทุนต่อแชทเทียบเฉลี่ยแคมเปญ", () => {
    const map = moneyMap(cards, RANGE);
    const a = map.find((r) => r.name === "ชุด A");
    expect(sum(a.cells, "spend")).toBe(a.spend);
    // เฉลี่ยแคมเปญ 5200/25 = 208 · วิดีโอ 100 (0.48 → 0) · ภาพนิ่ง 300 (1.44 → 3)
    expect(a.cells.map((c) => [c.name, c.tone])).toEqual([["ภาพนิ่ง", 3], ["วิดีโอ", 0]]);
    const b = map.find((r) => r.name === "ชุด B");
    expect(b.cells.find((c) => c.key === "22").tone).toBeNull();
  });
});

describe("levelLabel", () => {
  it("คำเรียกชั้นตามแพลตฟอร์ม", () => {
    expect(levelLabel("Meta Ads")).toBe("ชุดโฆษณา");
    expect(levelLabel("Google Ads")).toBe("กลุ่มโฆษณา");
    expect(levelLabel("TikTok Ads")).toBe("ad group");
    expect(levelLabel("Shopee Ads")).toBe("ชุดโฆษณา");
  });
});

describe("การตั้งค่า", () => {
  const row = { objective: "messages", resultLabel: null, status: "active", budget: 31_000 };
  it("ไม่มีงบ Meta = งบรายวัน / วันเริ่ม เป็น null · ไม่มี ROAS", () => {
    const list = new Map(campaignSettings(row, null, cards));
    expect(list.get("งบรายวัน")).toBeNull();
    expect(list.get("วันเริ่ม")).toBeNull();
    expect(list.get("งบเดือน")).toBe("฿31,000.00");
    expect([...list.keys()].some((k) => /ROAS/.test(k))).toBe(false);
  });
  it("มีงบ Meta = แสดงตามจริง", () => {
    const list = new Map(campaignSettings(row, { budget_level: "campaign", daily_budget: 1200, lifetime_budget: null, start_time: "2026-07-01T00:00:00+0700", learning: true, effective_status: "ACTIVE" }, cards));
    expect(list.get("งบรายวัน")).toBe("฿1,200.00");
    expect(list.get("ระดับงบ")).toBe("งบที่แคมเปญ (CBO)");
    expect(list.get("ชุดที่กำลังเรียนรู้")).toBe("มี");
    expect(list.get("งบตลอดแคมเปญ")).toBeNull();
  });
  it("ชุดโฆษณามี 3 กลุ่ม · กลุ่มเป้าหมาย การส่งโฆษณา ตำแหน่ง", () => {
    expect(ADSET_SETTING_GROUPS.map((g) => g.title)).toEqual(["กลุ่มเป้าหมาย", "การส่งโฆษณา", "ตำแหน่ง"]);
    expect(ADSET_SETTING_GROUPS[0].fields).toContain("อายุ");
  });
});

describe("คีย์ในลิงก์", () => {
  it("ชื่อไทยที่มี | & / ไปกลับผ่าน URLSearchParams ได้ตรง", () => {
    const key = "b_td|Meta Ads|ดูวิดีโอ 50% · 30 วัน / ทัก&ซื้อ";
    const p = new URLSearchParams();
    p.set("c", key);
    expect(new URLSearchParams(p.toString()).get("c")).toBe(key);
  });
});

/* ระบบ tab (สเปก 2026-12-11-campaign-tabs): tab ชุดโฆษณา / แอด = รวมทุกแคมเปญที่ผ่านตัวกรองหน้า */
describe("รายการรวมทุกแคมเปญ (tab ชุดโฆษณา / แอด)", () => {
  const other = [
    card("r1", 8, { campaign: "Remarketing", ad_group: "ชุด R", ad_id: "31", creative: "คารูเซล" }, { spend: 600, leads: 6 }),
    card("n1", 9, { campaign: "ไม่มีชุด", ad_group: null, ad_id: "41", creative: "ภาพเดียว" }, { spend: 300, leads: 3 }),
  ];
  const all = [...cards, ...other];
  const camp = (c) => ({ key: campaignKeyOf(c), name: c.campaign });
  const rows = [camp(cards[0]), camp(other[0]), camp(other[1])];

  it("ชุดของทุกแคมเปญ · บอกแคมเปญต้นทาง · key ไม่ซ้ำข้ามแคมเปญ · แคมเปญไม่มีชุดไม่ขึ้น", () => {
    const list = flatAdsets(rows, all, RANGE, PREV);
    expect(list.map((r) => [r.name, r.campaignName])).toEqual([["ชุด A", "Always-on"], ["ชุด B", "Always-on"], ["ชุด R", "Remarketing"], [NO_ADSET, "Always-on"]]);
    expect(new Set(list.map((r) => r.key)).size).toBe(list.length);
    expect(list[0]).toMatchObject({ campaignKey: rows[0].key, adsetKey: "ชุด A" });
    expect(sum(list, "share")).toBeCloseTo(1);
  });
  it("กรองแคมเปญเดียว (fc) = ชุดของแคมเปญนั้นเท่านั้น", () => {
    expect(flatAdsets(rows, all, RANGE, PREV, { campaign: rows[1].key }).map((r) => r.name)).toEqual(["ชุด R"]);
  });
  it("แอดแยกตามชุด · แคมเปญไม่มีชุด s ว่าง · ผลรวมเท่าทุกแคมเปญ", () => {
    const list = flatAds(rows, all, RANGE, PREV);
    expect(sum(list, "spend")).toBe(5200 + 600 + 300);
    expect(list.find((r) => r.name === "ภาพเดียว")).toMatchObject({ campaignName: "ไม่มีชุด", adsetKey: "", adsetName: null, adKey: "41" });
    expect(list.find((r) => r.adKey === "11")).toMatchObject({ adsetKey: "ชุด A", adsetName: "ชุด A" });
    expect(new Set(list.map((r) => r.key)).size).toBe(list.length);
  });
  it("กรองชุด (fs) = แอดในชุดนั้นของแคมเปญนั้น", () => {
    expect(flatAds(rows, all, RANGE, PREV, { campaign: rows[0].key, adset: "ชุด B" }).map((r) => r.adKey).sort()).toEqual(["21", "22"]);
  });
});
