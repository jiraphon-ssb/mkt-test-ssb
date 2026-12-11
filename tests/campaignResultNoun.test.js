/* 10 ธ.ค. 69 อาร์ต: หน้าแคมเปญเขียนผลลัพธ์ ChatGPT Ads ว่า "แชท / ต้นทุนต่อแชท" (คำของ Meta)
   → แถว ChatGPT ใช้ชื่อเหตุการณ์ที่ตั้งไว้ (เช่น กด LINE) · เลือกเฉพาะ ChatGPT หัวคอลัมน์/ยอดรวมใช้คำนั้น
   · หลายช่องทางปนกัน คง "แชท" (อาร์ตเคาะ 10 ธ.ค.: มุมมองรวมคงแชท) */
import { describe, expect, it } from "vitest";
import { campaignRows } from "../src/modules/marketing/adsCampaigns.js";
import { METRIC_LABEL, costPerNoun, resultNounOf, resultNounOfRows } from "../src/modules/marketing/ads/glossary.js";

const RANGE = { start: "2026-12-03T00:00:00.000Z", end: "2026-12-10T00:00:00.000Z" };
const card = (id, platform, label, over = {}) => ({
  id, track: "project", status: "measured", brand_id: "b_td", archived: true, ad_platform: platform,
  campaign: `C-${platform}`, creative: "ชิ้น A", result_label: label, brief: { channels: [platform], publish_at: null },
  metrics: { spend: 100, leads: 2, revenue: 0, impressions: 1000, clicks: 10, reach: 500, result_label: label, measured_at: "2026-12-05T09:00:00.000Z" },
  ...over,
});
const rowsOf = (cards) => campaignRows(cards, RANGE, { brands: [{ id: "b_td", name: "TEAMDEE" }], today: "2026-12-10" });

describe("ป้ายผลลัพธ์หน้าแคมเปญตามช่องทาง", () => {
  it("แถว ChatGPT Ads ติดชื่อเหตุการณ์ที่ตั้งไว้ · แถว Meta คง แชท", () => {
    const rows = rowsOf([card("g", "ChatGPT Ads", "กด LINE"), card("m", "Meta Ads", "การสนทนาผ่านข้อความที่เริ่มต้น")]);
    const chat = rows.find((r) => r.platform === "ChatGPT Ads"), meta = rows.find((r) => r.platform === "Meta Ads");
    expect(chat.resultLabel).toBe("กด LINE");
    expect(resultNounOf(chat)).toBe("กด LINE");
    expect(resultNounOf(meta)).toBe(METRIC_LABEL.chats);
  });
  it("ChatGPT ที่ไม่รู้เหตุการณ์ (แถวไฟล์ระดับบัญชี) ใช้คำกลาง ไม่ใช่ แชท", () => {
    const [row] = rowsOf([card("g", "ChatGPT Ads", null)]);
    expect(resultNounOf(row)).toBe("ผลลัพธ์ pixel");
  });
  it("หัวคอลัมน์/ยอดรวม: ช่องทางเดียว = คำของช่องทางนั้น · ปนกันหรือว่าง = แชท", () => {
    const chatOnly = rowsOf([card("g", "ChatGPT Ads", "กด LINE")]);
    const mixed = rowsOf([card("g", "ChatGPT Ads", "กด LINE"), card("m", "Meta Ads", "การสนทนาผ่านข้อความที่เริ่มต้น")]);
    expect(resultNounOfRows(chatOnly)).toBe("กด LINE");
    expect(resultNounOfRows(mixed)).toBe(METRIC_LABEL.chats);
    expect(resultNounOfRows([])).toBe(METRIC_LABEL.chats);
  });
  it("ต้นทุนต่อผลลัพธ์ตามคำ · แชท ใช้คำเดิม", () => {
    expect(costPerNoun(METRIC_LABEL.chats)).toBe(METRIC_LABEL.costPerChat);
    expect(costPerNoun("กด LINE")).toBe("ต้นทุนต่อกด LINE");
    expect(costPerNoun("Conversions")).toBe("ต้นทุนต่อ Conversions");   // คำอังกฤษเว้นวรรค (เดิม "ต้นทุนต่อConversions")
  });
});
