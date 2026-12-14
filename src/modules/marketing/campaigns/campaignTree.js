/* ============================================================
   campaignTree — หน้าแคมเปญเจาะ 3 ชั้น แคมเปญ → ชุดโฆษณา → แอด (pure · มีเทส)
   สเปก docs/superpowers/specs/2026-12-11-campaign-drilldown-design.md
   - ยอดแต่ละชั้นบวกกันได้เท่าชั้นบน: ค่าแอดที่ระบุชุด/แอดไม่ได้รวมในแถว "ไม่ระบุ…"
   - แอดหนึ่งตัว = โฆษณาหนึ่งตัว (ad_id) · ไม่มี id ใช้ชื่อ (ข้อมูลตัวอย่าง/ไฟล์)
   - ไม่มีคำตัดสิน (อยู่หน้า Optimize แอด) · ค่าที่ไม่มีคืน null ไม่เดา
   ============================================================ */
import { adFactRows, adPlatformOf, adsDailySeries, change, deliveryOf, fillDailySeries, share } from "../adsOverview.js";
import { NO_ADSET, campaignGroupKey, rollup } from "../adsCampaigns.js";
import { creativeAssetOf } from "../ads/metaCreativeContract.js";
import { fmtMoney } from "../dash/charts/theme.js";

export { NO_ADSET };
export const NO_AD = "ไม่ระบุแอด";

/** คำเรียกชั้นกลางตามแพลตฟอร์ม */
export function levelLabel(platform) {
  if (platform === "Google Ads") return "กลุ่มโฆษณา";
  if (platform === "TikTok Ads") return "ad group";
  return "ชุดโฆษณา";
}

export const adsetKeyOf = (c) => String(c.ad_group_id || c.ad_group || NO_ADSET);
export const adsetNameOf = (c) => c.ad_group || NO_ADSET;
export const adKeyOf = (c) => String(c.ad_id || c.creative || NO_AD);
export const adNameOf = (c) => c.creative || creativeAssetOf(c.creative_data ?? c.ad_creative)?.name || NO_AD;

const dayOf = (c) => String(c.fact_date ?? c.metrics?.measured_at ?? "").slice(0, 10);

/** แถวต่อคีย์ — ตัวเลขช่วงนี้ + เทียบช่วงก่อน + รายวัน · cards = การ์ดทุกช่วงของคีย์นั้น (ให้ชั้นถัดไปเทียบได้) */
export function nodeRows(cards, range, prevRange, keyOf, nameOf = keyOf) {
  const now = adFactRows(cards, range);
  const total = now.reduce((n, c) => n + (c.metrics?.spend ?? 0), 0);
  const prevRows = prevRange ? adFactRows(cards, prevRange) : [];
  const groups = new Map();
  for (const c of cards) {
    const key = keyOf(c);
    if (!groups.has(key)) groups.set(key, { key, name: nameOf(c), cards: [], now: [], prev: [] });
    groups.get(key).cards.push(c);
  }
  for (const c of now) groups.get(keyOf(c)).now.push(c);
  for (const c of prevRows) groups.get(keyOf(c)).prev.push(c);
  return [...groups.values()].filter((g) => g.now.length).map((g) => {
    const m = rollup(g.now), p = rollup(g.prev);
    const cpl = share(m.spend, m.leads), prevCpl = prevRange ? share(p.spend, p.leads) : null;
    const delivery = deliveryOf(m), prevFreq = prevRange ? share(p.impressions, p.reach) : null;
    const full = fillDailySeries(adsDailySeries(g.now, range), range);
    const days = g.now.filter((c) => (c.metrics?.spend ?? 0) > 0).map(dayOf).filter(Boolean).sort();
    const asset = g.now.map((c) => creativeAssetOf(c.creative_data ?? c.ad_creative)).find(Boolean) ?? null;
    return {
      key: g.key, name: g.name, cards: g.cards, asset, platform: adPlatformOf(g.now[0]),
      spend: m.spend, leads: m.leads, revenue: m.revenue, cpl, roas: m.revenue > 0 ? share(m.revenue, m.spend) : null,
      ...delivery, linkClicks: m.linkClicks, linkCtr: share(m.linkClicks, m.linkImpressions), linkCpc: share(m.linkSpend, m.linkClicks),
      share: share(m.spend, total), complete: m.complete,
      delta: prevRange ? { spend: change(m.spend, p.spend), leads: change(m.leads, p.leads), cpl: change(cpl, prevCpl), frequency: change(delivery.frequency, prevFreq) }
        : { spend: null, leads: null, cpl: null, frequency: null },
      series: { days: full.map((d) => d.day), spend: full.map((d) => d.spend), leads: full.map((d) => d.leads), cpl: full.map((d) => d.cpl), frequency: full.map((d) => d.frequency), ctr: full.map((d) => d.ctr) },
      firstDay: days[0] ?? null, lastDay: days[days.length - 1] ?? null,
      adCount: new Set(g.now.map(adKeyOf)).size,
    };
  }).sort((a, b) => b.spend - a.spend || a.name.localeCompare(b.name, "th"));
}

/** ต้นไม้ของแคมเปญเดียว — ชุดโฆษณา + แอดทั้งแคมเปญ */
export function campaignTree(campaignCards, range, prevRange) {
  return {
    adsets: nodeRows(campaignCards, range, prevRange, adsetKeyOf, adsetNameOf),
    ads: nodeRows(campaignCards, range, prevRange, adKeyOf, adNameOf),
    hasAdsets: campaignCards.some((c) => c.ad_group),
  };
}

/** โทนต้นทุนต่อแชทเทียบเฉลี่ยแคมเปญ 0 (ถูกมาก) … 4 (แพงมาก) · ไม่มีผลลัพธ์ = null — ข้อเท็จจริง ไม่ใช่คำตัดสิน */
const toneOf = (cpl, avg) => {
  if (cpl == null || avg == null || avg <= 0) return null;
  const r = cpl / avg;
  return r <= 0.6 ? 0 : r <= 0.9 ? 1 : r <= 1.1 ? 2 : r <= 1.5 ? 3 : 4;
};

/** แผนที่เงิน: แถบละชุด ช่องละแอด กว้างตามค่าแอด */
export function moneyMap(campaignCards, range) {
  const now = adFactRows(campaignCards, range);
  const t = rollup(now);
  const avg = share(t.spend, t.leads);
  return nodeRows(campaignCards, range, null, adsetKeyOf, adsetNameOf).map((set) => ({
    key: set.key, name: set.name, spend: set.spend, leads: set.leads, cpl: set.cpl, share: set.share,
    cells: nodeRows(set.cards, range, null, adKeyOf, adNameOf).map((ad) => ({
      key: ad.key, name: ad.name, spend: ad.spend, leads: ad.leads, cpl: ad.cpl, share: share(ad.spend, set.spend), tone: toneOf(ad.cpl, avg),
    })),
  }));
}

const OBJECTIVE_LABEL = { messages: "ทักแชท", leads: "เก็บลีด", sales: "ยอดขาย", traffic: "คนเข้าเว็บ", awareness: "การรับรู้", engagement: "การมีส่วนร่วม" };
const STATUS_LABEL = { ACTIVE: "เปิดอยู่", PAUSED: "หยุดชั่วคราว", CAMPAIGN_PAUSED: "หยุดที่แคมเปญ", ARCHIVED: "เก็บแล้ว", active: "เปิดอยู่", paused: "ปิดอยู่" };
const thaiDate = (iso) => {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? new Date(t).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Bangkok" }) : null;
};
const money = (v) => (v == null ? null : fmtMoney(v));

/** การตั้งค่าแคมเปญที่มีอยู่จริง · budget = snapshot งบ Meta ล่าสุด (null = ยังไม่มี → ค่าเป็น null) */
export function campaignSettings(row, budget, cards = []) {
  const status = budget?.effective_status ?? row.status;
  return [
    ["เป้าหมายแคมเปญ", row.objective ? OBJECTIVE_LABEL[row.objective] ?? row.objective : null],
    ["เหตุการณ์ผลลัพธ์", row.resultLabel ?? null],
    ["สถานะ", status && status !== "unknown" ? STATUS_LABEL[status] ?? status : null],
    ["ระดับงบ", budget?.budget_level === "campaign" ? "งบที่แคมเปญ (CBO)" : budget?.budget_level === "adset" ? "งบที่ชุดโฆษณา (ABO)" : null],
    ["งบรายวัน", money(budget?.daily_budget ?? null)],
    ["งบตลอดแคมเปญ", money(budget?.lifetime_budget ?? null)],
    ["งบคงเหลือ", money(budget?.budget_remaining ?? null)],
    ["วันเริ่ม", budget?.start_time ? thaiDate(budget.start_time) : null],
    ["วันจบ", budget?.stop_time ? thaiDate(budget.stop_time) : null],
    ["ชุดที่กำลังเรียนรู้", budget ? (budget.learning ? "มี" : "ไม่มี") : null],
    ["งบเดือน", money(row.budget ?? null)],
    ["id แคมเปญ", cards.find((c) => c.campaign_id)?.campaign_id ?? null],
  ];
}

/** การตั้งค่าชุดโฆษณา — ยังไม่ได้ดึงจาก Meta (งานถัดไป แตะ Supabase) · หน้าแสดงเป็นช่อง "รอข้อมูล" */
export const ADSET_SETTING_GROUPS = [
  { title: "กลุ่มเป้าหมาย", fields: ["อายุ", "เพศ", "พื้นที่", "ความสนใจ", "กลุ่มที่กำหนดเอง", "กลุ่มที่ยกเว้น"] },
  { title: "การส่งโฆษณา", fields: ["เป้าหมายการปรับ", "วิธีประมูล", "งบชุดโฆษณา", "ตารางเวลา", "ปลายทาง", "Attribution"] },
  { title: "ตำแหน่ง", fields: ["แพลตฟอร์ม", "ตำแหน่งที่แสดง"] },
];

/** สัดส่วนเป็น % เต็ม ("80%") — สัดส่วนค่าแอดไม่ต้องมีทศนิยม (fmtPct ให้ 2 ตำแหน่งเสมอ) */
export const pctWhole = (x) => (x == null || !Number.isFinite(x) ? "—" : `${Math.round(x * 100)}%`);

/* ---------- ระบบ tab (สเปก 2026-12-11-campaign-tabs): รายการรวมทุกแคมเปญ ---------- */
const SEP = "␟";   // คั่น key แคมเปญ/ชุด/แอด (ไม่มีในชื่อจริง)
function byCampaign(campaigns, cards, only) {
  const want = only ? campaigns.filter((r) => r.key === only) : campaigns;
  const keys = new Set(want.map((r) => r.key));
  const groups = new Map(want.map((r) => [r.key, []]));
  for (const c of cards) { const k = campaignGroupKey(c); if (keys.has(k)) groups.get(k).push(c); }
  return want.map((r) => ({ row: r, cards: groups.get(r.key) }));
}
const reshare = (list) => {
  const total = list.reduce((n, r) => n + r.spend, 0);
  return list.map((r) => ({ ...r, share: share(r.spend, total) })).sort((a, b) => b.spend - a.spend || a.name.localeCompare(b.name, "th"));
};

/** tab ชุดโฆษณา: ทุกชุดของแคมเปญที่ผ่านตัวกรองหน้า · แคมเปญที่ไม่มีชุดเลยไม่ขึ้น · filter.campaign = fc */
export function flatAdsets(campaigns, cards, range, prevRange, filter = {}) {
  return reshare(byCampaign(campaigns, cards, filter.campaign).flatMap(({ row, cards: cc }) => {
    if (!cc.some((c) => c.ad_group)) return [];
    return nodeRows(cc, range, prevRange, adsetKeyOf, adsetNameOf).map((n) => ({
      ...n, key: `${row.key}${SEP}${n.key}`, campaignKey: row.key, campaignName: row.name, brand: row.brand ?? null, adsetKey: n.key,
    }));
  }));
}

/** tab แอด: แอดต่อชุด (แอดเดียวกันอยู่สองชุด = สองแถว เหมือน Ads Manager) · แคมเปญไม่มีชุด adsetKey = "" · filter.campaign / filter.adset */
export function flatAds(campaigns, cards, range, prevRange, filter = {}) {
  return reshare(byCampaign(campaigns, cards, filter.campaign).flatMap(({ row, cards: cc }) => {
    const hasSets = cc.some((c) => c.ad_group);
    const sets = hasSets ? nodeRows(cc, range, prevRange, adsetKeyOf, adsetNameOf) : [{ key: "", name: null, cards: cc }];
    return sets.filter((s) => !filter.adset || s.key === filter.adset).flatMap((s) =>
      nodeRows(s.cards, range, prevRange, adKeyOf, adNameOf).map((n) => ({
        ...n, key: `${row.key}${SEP}${s.key}${SEP}${n.key}`, campaignKey: row.key, campaignName: row.name, brand: row.brand ?? null, adsetKey: s.key, adsetName: s.name, adKey: n.key,
      })));
  }));
}
