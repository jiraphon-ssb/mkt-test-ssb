import { describe, it, expect } from "vitest";
import { adsSourceAccess, factsToAdCards, adsCardsForSource, pilotSummary, factsLoadRange, normalizeAdsSource, ADS_SOURCE_OPTIONS } from "../src/modules/marketing/ads/adsFacts.js";
import { adFactRows, adsByBrandChannel } from "../src/modules/marketing/adsOverview.js";
import { adsRollup } from "../src/modules/marketing/mktAnalytics.js";

const conn = (patch = {}) => ({ id: "conn-1", provider: "meta", brand_id: "teamdee", external_account_id: "act_111", account_name: "TEAMDEE", status: "connected", last_success_at: "2026-09-14T03:00:00Z", ...patch });
const fact = (patch = {}) => ({
  connection_id: "conn-1", fact_date: "2026-09-10", level: "ad", lead_event: "messaging_conversation_started_7d",
  campaign_id: "c1", campaign_name: "Sofa Sale", ad_group_id: "s1", ad_group_name: "BKK", ad_id: "a1", ad_name: "Video A",
  spend: 1500.5, impressions: 40000, reach: 30000, clicks: 800, link_clicks: 600, leads: 30,
  attributed_conversions: null, attributed_value: null, attribution_window: "platform_default", ...patch,
});

describe("factsToAdCards", () => {
  it("แถว fact → การ์ดแอดรูปเดียวกับ mock ที่ตัวคำนวณเดิมอ่านได้", () => {
    const [card] = factsToAdCards([fact()], [conn()], { today: "2026-09-14" });
    expect(card).toMatchObject({
      id: "mf_conn-1_2026-09-10_a1", source: "meta", track: "project", status: "measured", brand_id: "teamdee",
      campaign: "Sofa Sale", creative: "Video A", ad_platform: "Meta Ads", provisional: false,
      connection_id: "conn-1", currency: "THB", result_event: "messaging_conversation_started_7d",
      result_label: "การสนทนาผ่านข้อความที่เริ่มต้น",
      brief: { channels: ["Meta Ads"], publish_at: null },
      metrics: { spend: 1500.5, impressions: 40000, reach: 30000, clicks: 800, link_clicks: 600, leads: 30, conversions: 30, revenue: null, new_revenue: null },
    });
    const at = new Date(card.metrics.measured_at);
    expect([at.getFullYear(), at.getMonth() + 1, at.getDate()]).toEqual([2026, 9, 10]);   // เที่ยงวันตามเวลาเครื่อง → ตกวันเดียวกันเสมอ
    expect(card.metrics.cpl).toBeCloseTo(50.0167, 3);
  });
  it("ใช้ชนิดผลที่บันทึกตอนดึงยอด แม้บัญชีเปลี่ยนการตั้งค่าแล้ว", () => {
    const [card] = factsToAdCards([fact({ lead_event: "lead" })], [conn({ currency: "USD", config: { leadEvent: "messaging_conversation_started_7d" } })], { today: "2026-09-14" });
    expect(card).toMatchObject({ currency: "USD", result_event: "lead", result_label: "Lead" });
    expect(card.metrics).toMatchObject({ result_event: "lead", result_label: "Lead" });
  });
  it("ตัวคำนวณเดิมนับการ์ดจริงได้ (ช่องทาง Meta Ads · ยอดรวมถูก)", () => {
    const cards = factsToAdCards([fact(), fact({ ad_id: "a2", spend: 499.5, leads: 10 })], [conn()], { today: "2026-09-14" });
    const range = { start: new Date(2026, 8, 1).toISOString(), end: new Date(2026, 9, 1).toISOString() };
    expect(adFactRows(cards, range).length).toBe(2);
    expect(adsRollup(cards, range)).toMatchObject({ spend: 2000, leads: 40 });
  });
  it("ยอดขาย: บัญชีที่มี purchase value อย่างน้อยหนึ่งแถว → แถวที่ไม่มี = 0 · บัญชีที่ไม่เคยมี = null ทั้งหมด", () => {
    const cards = factsToAdCards([
      fact({ attributed_value: 12000 }), fact({ ad_id: "a2" }),
      fact({ connection_id: "conn-2", ad_id: "b1" }),
    ], [conn(), conn({ id: "conn-2", brand_id: "jk", external_account_id: "act_222" })], { today: "2026-09-14" });
    expect(cards.map((c) => c.metrics.revenue)).toEqual([12000, 0, null]);
  });
  it("จำนวนการซื้อ: บัญชีที่วัด purchase ได้ แถวที่ไม่มี = 0 · บัญชีที่ไม่เคยมี = null (ไม่ใช่ 0)", () => {
    const cards = factsToAdCards([
      fact({ attributed_conversions: "3" }), fact({ ad_id: "a2" }),
      fact({ connection_id: "conn-2", ad_id: "b1" }),
    ], [conn(), conn({ id: "conn-2", brand_id: "jk", external_account_id: "act_222" })], { today: "2026-09-14" });
    expect(cards.map((c) => c.metrics.purchases)).toEqual([3, 0, null]);
  });
  it("วันนี้ = provisional · connection ที่ปิด/ไม่รู้จัก ไม่แสดง · ชื่อว่างใช้ id แทน", () => {
    const cards = factsToAdCards([
      fact({ fact_date: "2026-09-14", campaign_name: "", ad_name: "" }),
      fact({ connection_id: "conn-off" }), fact({ connection_id: "ghost" }),
    ], [conn(), conn({ id: "conn-off", status: "disabled" })], { today: "2026-09-14" });
    expect(cards.length).toBe(1);
    expect(cards[0]).toMatchObject({ provisional: true, campaign: "c1", creative: "a1" });
  });
  it("ตัวเลขที่มาเป็น string (numeric จาก PostgREST) แปลงเป็น number · null คงเป็น null", () => {
    const [card] = factsToAdCards([fact({ spend: "10.25", reach: null })], [conn()], { today: "2026-09-14" });
    expect(card.metrics.spend).toBe(10.25);
    expect(card.metrics.reach).toBeNull();
  });
});

describe("adsCardsForSource", () => {
  const mockAd = { id: "ma_1", track: "project", brief: { channels: ["Facebook"] }, metrics: {} };
  const content = { id: "c_1", track: "content", brief: { channels: ["Facebook"] }, metrics: {} };
  const real = { id: "mf_x", track: "project", brief: { channels: ["Meta Ads"] }, metrics: {} };
  it("mock = การ์ดเดิมทั้งหมด · Meta Pilot = ตัดการ์ดแอดจำลองทุกใบออกก่อนใส่ข้อมูลจริง (ไม่ผสม)", () => {
    expect(adsCardsForSource([mockAd, content], "mock", [real])).toEqual([mockAd, content]);
    expect(adsCardsForSource([mockAd, content], "meta_pilot", [real])).toEqual([content, real]);
    expect(adsCardsForSource([mockAd], "meta_pilot", [])).toEqual([]);
    const projectNoChannel = { id: "ma_2", track: "project", brief: { channels: [] }, metrics: { spend: 5 } };   // adsRollup นับใบนี้ด้วย
    expect(adsCardsForSource([projectNoChannel, content], "meta_pilot", [])).toEqual([content]);
  });
  it("ค่าที่ไม่รู้จัก → mock · ตัวเลือกมีแค่ข้อมูลจำลองกับ Meta Pilot", () => {
    expect(normalizeAdsSource("live")).toBe("mock");
    expect(normalizeAdsSource("meta_pilot")).toBe("meta_pilot");
    expect(ADS_SOURCE_OPTIONS.map(([k]) => k)).toEqual(["mock", "meta_pilot"]);
  });
});

describe("pilotSummary / factsLoadRange", () => {
  it("นับบัญชีที่เปิดใช้ · อัปเดตล่าสุด · ช่วงข้อมูล · มีวันนี้ที่ยังไม่จบไหม", () => {
    const summary = pilotSummary([conn(), conn({ id: "c2", last_success_at: "2026-09-14T05:00:00Z" }), conn({ id: "c3", status: "disabled", last_success_at: "2026-09-14T09:00:00Z" })],
      [fact({ fact_date: "2026-09-01" }), fact({ fact_date: "2026-09-14" })], { today: "2026-09-14" });
    expect(summary).toMatchObject({ accounts: 2, lastSuccessAt: "2026-09-14T03:00:00Z", from: "2026-09-01", to: null, through: null, rows: 2, provisionalToday: true, empty: false });
    expect(summary.accountHealth.find((a) => a.id === "c2").problem).toBe(true);
    expect(pilotSummary([], [], { today: "2026-09-14" })).toMatchObject({ accounts: 0, lastSuccessAt: null, empty: true, provisionalToday: false });
  });
  it("โหลดย้อนหลังพอสำหรับเทียบเดือนก่อน + backfill (200 วัน)", () => {
    expect(factsLoadRange("2026-09-14")).toEqual({ from: "2026-02-27", to: "2026-09-14" });
  });
});

describe("adsSourceAccess — ใครเห็นยอดจริง ใครสลับได้", () => {
  it("สมาชิกทั่วไปเห็นยอดจริงเป็นค่าเริ่ม และสลับกลับไปข้อมูลจำลองไม่ได้", () => {
    expect(adsSourceAccess({ demo: false, role: "creator", stored: "mock" })).toEqual({ source: "meta_pilot", canSwitch: false, canPreview: false });
  });
  it("หัวหน้าทีมที่ใช้ระบบจริงจะไม่กลับไปอ่านข้อมูลจำลองตามค่าเก่าในเบราว์เซอร์", () => {
    for (const stored of ["mock", null, "invalid"]) {
      expect(adsSourceAccess({ demo: false, role: "team_lead", stored })).toEqual({ source: "meta_pilot", canSwitch: false, canPreview: true });
    }
  });
  it("เปิดข้อมูลตัวอย่างเฉพาะในเดโม", () => {
    expect(adsSourceAccess({ demo: true, role: "team_lead", stored: "meta_pilot" })).toEqual({ source: "mock", canSwitch: false, canPreview: false });
    expect(adsSourceAccess({ demo: false, role: null, stored: "meta_pilot" })).toEqual({ source: "meta_pilot", canSwitch: false, canPreview: false });
  });
});

/* 8 ต.ค.: ค่าแอดจาก Google / ChatGPT เข้าระบบทางไฟล์ เป็นแถวระดับบัญชี (level='account')
   เดิมการ์ดทุกใบติดป้าย Meta ตายตัว → ค่าแอดช่องทางอื่นถูกนับเป็นของ Meta ตอนแยกตามแพลตฟอร์ม */
describe("factsToAdCards — หลาย provider", () => {
  const c = (id, provider) => conn({ id, provider, external_account_id: `x_${id}`, brand_id: "teamdee" });
  const accFact = (connId, date, spend) => fact({
    connection_id: connId, fact_date: date, level: "account", spend,
    campaign_id: "", campaign_name: "", ad_group_id: "", ad_group_name: "", ad_id: "", ad_name: "",
    impressions: null, reach: null, clicks: null, link_clicks: null, leads: null,
  });

  it("แถวระดับบัญชีของ Google กลายเป็นการ์ดที่ติดป้าย Google Ads", () => {
    const cards = factsToAdCards([accFact("c1", "2026-10-01", 1234.5)], [c("c1", "google")], { today: "2026-10-02" });
    expect(cards).toHaveLength(1);
    expect(cards[0].source).toBe("google");
    expect(cards[0].ad_platform).toBe("Google Ads");
    expect(cards[0].brief.channels).toEqual(["Google Ads"]);
    expect(cards[0].metrics.spend).toBe(1234.5);
  });

  it("ChatGPT ads ติดป้าย ChatGPT Ads", () => {
    const cards = factsToAdCards([accFact("c2", "2026-10-01", 600)], [c("c2", "openai")], { today: "2026-10-02" });
    expect(cards[0].source).toBe("openai");
    expect(cards[0].ad_platform).toBe("ChatGPT Ads");
  });

  it("แถวระดับบัญชีบอกบนหัวการ์ดว่าเป็นยอดทั้งบัญชี ไม่ใช่แคมเปญที่ไม่ระบุชื่อ", () => {
    const [card] = factsToAdCards([accFact("c3", "2026-10-01", 10)], [c("c3", "google")], { today: "2026-10-02" });
    expect(card.title).toBe("ads — Google Ads ทั้งบัญชี");
  });

  it("ผลลัพธ์แบบ Meta ไม่ไปติดกับ provider อื่น", () => {
    const [card] = factsToAdCards([accFact("c4", "2026-10-01", 10)], [c("c4", "openai")], { today: "2026-10-02" });
    expect(card.result_event).toBe(null);
    expect(card.result_label).toBe(null);
  });

  it("Meta ยังเป็น Meta Ads เหมือนเดิม (ไม่ถอยหลัง)", () => {
    const [card] = factsToAdCards([fact()], [conn()], { today: "2026-09-14" });
    expect(card.source).toBe("meta");
    expect(card.ad_platform).toBe("Meta Ads");
    expect(card.result_label).toBe("การสนทนาผ่านข้อความที่เริ่มต้น");
  });
});

/* 9 ต.ค. 69: บัญชี Google ของ TEAMDEE ลงยอดจากไฟล์ไว้ก่อน (ระดับบัญชี) แล้วจะเชื่อม API ทีหลัง (ระดับโฆษณา)
   บัญชี×วันเดียวกันจึงมีได้ทั้งสองระดับ — เป็นเงินก้อนเดียวกัน ห้ามบวกกัน */
describe("factsToAdCards — บัญชี×วันที่มีทั้งระดับบัญชีและระดับโฆษณา", () => {
  const g = conn({ id: "g1", provider: "google", external_account_id: "1234567890" });
  const acc = (date, spend) => fact({ connection_id: "g1", fact_date: date, level: "account", spend, campaign_id: "", campaign_name: "", ad_group_id: "", ad_group_name: "", ad_id: "", ad_name: "" });
  const ad = (date, adId, spend) => fact({ connection_id: "g1", fact_date: date, level: "ad", ad_id: adId, spend });
  const total = (cards) => cards.reduce((n, card) => n + card.metrics.spend, 0);

  it("Google ปนไฟล์ที่มีแค่ค่าแอดกับ API ที่ยืนยันยอดศูนย์ ไม่สร้าง ROAS ศูนย์ทั้งช่วง", () => {
    const cards = factsToAdCards([
      { ...acc("2026-10-05", 300), impressions:null, clicks:null, reach:null, leads:null },
      { ...ad("2026-10-06", "a1", 100), attributed_value:0 },
    ], [g], { today:"2026-10-09" });
    expect(cards.map(c=>c.metrics.revenue)).toEqual([null,0]);
    const channel = start => adsByBrandChannel(cards, {start, end:"2026-10-07"}, [{id:g.brand_id}], [], "2026-10-06")[0].channels[0];
    expect(channel("2026-10-05")).toMatchObject({partialDelivery:true, spend:400, revenue:null, roas:null, delivery:{ctr:null, cpm:null, cpc:null}});
    expect(channel("2026-10-06")).toMatchObject({partialDelivery:false, spend:100, revenue:0, roas:0});
  });
  it("Google ขาดมูลค่าบางวัน แม้มีมูลค่าบวกวันอื่นก็ไม่เติมศูนย์แบบ Meta", () => {
    const cards = factsToAdCards([ad("2026-10-05","a1",300), {...ad("2026-10-06","a1",100),attributed_value:800}], [g], {today:"2026-10-09"});
    expect(cards.map(c=>c.metrics.revenue)).toEqual([null,800]);
  });

  it("วันที่มีแถวระดับโฆษณาแล้ว ไม่นับแถวระดับบัญชีของวันนั้นซ้ำ", () => {
    const cards = factsToAdCards([acc("2026-10-06", 333.63), ad("2026-10-06", "a1", 200), ad("2026-10-06", "a2", 133.63)], [g], { today: "2026-10-09" });
    expect(cards).toHaveLength(2);
    expect(total(cards)).toBeCloseTo(333.63, 2);
  });

  it("วันที่มีแต่ระดับบัญชี (ยังไม่มีข้อมูลจาก API) ยังนับตามปกติ", () => {
    const cards = factsToAdCards([acc("2026-10-05", 688.78), acc("2026-10-06", 333.63), ad("2026-10-06", "a1", 333.63)], [g], { today: "2026-10-09" });
    expect(total(cards)).toBeCloseTo(688.78 + 333.63, 2);
  });

  it("แยกตามบัญชี — ระดับโฆษณาของบัญชีอื่นไม่ทำให้แถวระดับบัญชีของอีกบัญชีหาย", () => {
    const other = conn({ id: "m1" });
    const cards = factsToAdCards([acc("2026-10-06", 333.63), fact({ connection_id: "m1", fact_date: "2026-10-06", spend: 50 })], [g, other], { today: "2026-10-09" });
    expect(total(cards)).toBeCloseTo(383.63, 2);
  });
});

/* ข้อมูลจากไฟล์อัปโหลดมาเป็นรอบ ไม่ได้ดึงทุกเช้า — การ์ดต้องรู้ว่ามาจากไฟล์ จังหวะงบจะได้นับถึงวันที่ไฟล์มีจริง (ตรวจ 10 พ.ย.) */
describe("factsToAdCards — บอกว่าแถวมาจากไฟล์", () => {
  it("บัญชีไฟล์ (config.source = file) → file_import = true · บัญชี API → false", () => {
    const [fileCard] = factsToAdCards([fact({ connection_id: "g1", level: "account", ad_id: "" })], [conn({ id: "g1", provider: "google", config: { source: "file" } })], { today: "2026-11-10" });
    const [apiCard] = factsToAdCards([fact()], [conn()], { today: "2026-11-10" });
    expect(fileCard.file_import).toBe(true);
    expect(apiCard.file_import).toBe(false);
  });
});

describe("factsToAdCards — ป้ายผลลัพธ์ของ ChatGPT Ads", () => {
  const openai = conn({ id: "o1", provider: "openai", external_account_id: "adv_1", config: { leadEvent: "contact_line_clicked" } });
  it("แถวระดับ ad ใช้ป้ายตามเหตุการณ์ของรอบที่เขียนยอด", () => {
    const [card] = factsToAdCards([fact({ connection_id: "o1", level: "ad", lead_event: "contact_line_clicked" })], [openai], { today: "2026-12-10" });
    expect([card.result_event, card.result_label, card.metrics.result_label]).toEqual(["contact_line_clicked", "กด LINE", "กด LINE"]);
    const [dflt] = factsToAdCards([fact({ connection_id: "o1", level: "ad", lead_event: "lead_created" })], [openai], { today: "2026-12-10" });
    expect([dflt.result_event, dflt.result_label]).toEqual(["lead_created", "Lead (pixel)"]);
  });
  it("แถวระดับบัญชี (ไฟล์) → ป้ายเป็น null ตามเดิม", () => {
    const [card] = factsToAdCards([fact({ connection_id: "o1", level: "account", ad_id: "" })], [openai], { today: "2026-12-10" });
    expect([card.result_event, card.result_label]).toEqual([null, null]);
  });
});
