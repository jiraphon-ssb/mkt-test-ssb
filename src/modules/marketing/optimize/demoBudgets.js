/* งบจำลองของโหมดตัวอย่าง — หน้า Optimize มีอะไรให้ดูโดยไม่ต้องต่อ Meta · ใช้เฉพาะ source = mock (ห้ามปนกับข้อมูลจริง)
   งบ ≈ ค่าแอดเฉลี่ยต่อวันที่ใช้จริง ÷ 0.95 (ใช้งบเกือบหมด) · ทุกแคมเปญลำดับที่ 4 ตั้งงบเผื่อ 60% (ใช้ไม่หมด)
   ทุกแคมเปญลำดับที่ 5 กำลังเรียนรู้ · ความถี่ = การเห็น ÷ คนเห็น ของการ์ด */
import { adFactRows, adPlatformOf } from "../adsOverview.js";
import { campaignKeyOf } from "../adsCampaigns.js";

const ceilTens = (n) => Math.ceil(Math.round(n * 100) / 100 / 10) * 10;

export function demoMetaBudgets(cards, range, today) {
  const groups = new Map();
  for (const c of adFactRows(cards, range)) {
    if (adPlatformOf(c) !== "Meta Ads") continue;
    const id = c.campaign_id || campaignKeyOf(c);
    const g = groups.get(id) ?? { id, name: c.campaign ?? null, spend: 0, days: new Set(), impressions: 0, reach: 0 };
    const spend = c.metrics?.spend ?? 0;
    g.spend += spend;
    if (spend > 0) g.days.add(String(c.fact_date ?? c.metrics?.measured_at ?? "").slice(0, 10));
    g.impressions += c.metrics?.impressions ?? 0; g.reach += c.metrics?.reach ?? 0;
    groups.set(id, g);
  }
  return [...groups.values()].filter((g) => g.spend > 0).sort((a, b) => b.spend - a.spend).map((g, i) => {
    const perDay = g.spend / g.days.size;
    return {
      connection_id: "demo", campaign_id: g.id, campaign_name: g.name, status: "ACTIVE", effective_status: "ACTIVE", budget_level: "campaign",
      daily_budget: ceilTens((perDay / 0.95) * (i % 4 === 3 ? 1.6 : 1)), lifetime_budget: null, budget_remaining: null,
      start_time: null, stop_time: null, reach_7d: g.reach || null, frequency_7d: g.reach > 0 ? Math.round((g.impressions / g.reach) * 100) / 100 : null,
      learning: i % 5 === 4, observed_at: `${today}T01:00:00.000Z`,
    };
  });
}
