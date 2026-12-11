/* ข้อมูลจริงบัญชีเพจหลัก-JK1 · 7 วัน 4–10 ธ.ค. 2569 (สเปก 2026-12-11 ads-optimize ข้อ 3) เป็นการ์ดรายวัน + snapshot งบ
   ค่าเฉลี่ยบัญชี = 11,540.71 ÷ 425 = ฿27.15 ต่อแชท · id เป็นของปลอม */
export const TODAY = "2026-12-11";
export const DATA_THROUGH = "2026-12-10";
export const RANGE = { start: "2026-12-04T00:00:00.000Z", end: "2026-12-11T00:00:00.000Z" };
export const PREV_RANGE = { start: "2026-11-27T00:00:00.000Z", end: "2026-12-04T00:00:00.000Z" };
export const BRANDS = [{ id: "b_jk", name: "JK Design" }];
export const ACCOUNT = "act_1033951690519268";

export const CAMPAIGNS = [
  { id: "120200000000000001", name: "NEW · หว่าน · VDO", budget: 500, spend: 3393.41, leads: 228, frequency: 1.30 },
  { id: "120200000000000002", name: "RE · VDO", budget: 500, spend: 3398.42, leads: 107, frequency: 4.97 },
  { id: "120200000000000003", name: "NEW · หว่าน · PIC", budget: 500, spend: 3403.39, leads: 72, frequency: 1.37 },
  { id: "120200000000000004", name: "RE · PIC", budget: 200, spend: 1345.49, leads: 18, frequency: 4.90 },
];
export const ID = Object.fromEntries(CAMPAIGNS.map((c) => [c.name, c.id]));

const day = (startIso, i) => new Date(new Date(startIso).getTime() + i * 86_400_000).toISOString().slice(0, 10);

/** การ์ดรายวันของแคมเปญหนึ่ง · revenue/purchases ต่อวัน (ไม่ส่ง = ไม่รู้) */
export function campaignCards(c, { startIso = RANGE.start, days = 7, spend = c.spend, leads = c.leads, revenue = null, purchases = null, name = c.name } = {}) {
  return Array.from({ length: days }, (_, i) => {
    const d = day(startIso, i);
    const dayLeads = Math.floor(leads / days) + (i < leads % days ? 1 : 0);
    return {
      id: `${c.id}_${d}`, track: "project", status: "measured", archived: true, brand_id: "b_jk",
      ad_platform: "Meta Ads", source: "meta", campaign: name, campaign_id: c.id, creative: `${name} ชิ้น 1`, ad_id: `${c.id}9`,
      account_id: ACCOUNT, connection_id: "conn-jk1", fact_date: d,
      brief: { channels: ["Meta Ads"], publish_at: null },
      metrics: { spend: spend / days, leads: dayLeads, revenue, purchases, impressions: 10_000, reach: 10_000 / c.frequency, link_clicks: 120,
        measured_at: `${d}T05:00:00.000Z` },
    };
  });
}

export const cards = CAMPAIGNS.flatMap((c) => campaignCards(c));

export function snapshot(c, over = {}) {
  return {
    connection_id: "conn-jk1", campaign_id: c.id, campaign_name: c.name, status: "ACTIVE", effective_status: "ACTIVE", budget_level: "campaign",
    daily_budget: c.budget, lifetime_budget: null, budget_remaining: null, start_time: "2026-11-20T09:00:00+0700", stop_time: null,
    reach_7d: 1000, frequency_7d: c.frequency, learning: false, observed_at: "2026-12-11T01:12:00.000Z", ...over,
  };
}
export const snapshots = CAMPAIGNS.map((c) => snapshot(c));
