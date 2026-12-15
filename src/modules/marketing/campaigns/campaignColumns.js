import { daysInclusive, isoDay } from "../adsScope.js";
import { printable, PROFILE_FIELDS } from "./campaignProfiles.js";
import { metricLabels, periodPair, resultName, spanText } from "./campaignInsights.js";

export const columnLabels = (noun) => ({ ...PROFILE_FIELDS, ...metricLabels(noun) });
export const PRESETS = {
  results: ["status", "daily", "spend", "leads", "cpl", "linkCtr"],
  delivery: ["status", "spend", "impressions", "linkClicks", "linkCtr", "linkCpc", "frequency"],
  budget: ["status", "daily", "spend", "usage", "leads", "cpl"],
};
export const presetNames = { results: "ผลลัพธ์", delivery: "การส่งโฆษณา", budget: "งบรายวัน" };
export const kindOfTab = (tab) => tab === "ad" ? "ad" : tab === "adset" ? "adset" : "campaign";
export function columnGroups(channel, kind) {
  const allows = (p) => channel === "all" || channel === p;
  const more = kind === "campaign" ? ["objective", "strategy", "daily", "usage", "budget"] : kind === "adset"
    ? [
      "location",
      "audience",
      "placement",
      "strategy",
      "daily",
      "usage",
      ...(allows("Google Ads") ? ["keywords"] : []),
      ...(allows("ChatGPT Ads") ? ["context"] : []),
    ]
    : ["format", "headline", "destination"];
  return {
    "ข้อมูลทั่วไป": ["status", "platform", "brand", "id", ...(kind === "campaign" ? [] : ["parent"]), "currency", "event"],
    "ผลงาน": ["spend", "leads", "cpl", "revenue", "roas"],
    "การส่งโฆษณา": ["impressions", "reach", "clicks", "ctr", "cpc", "linkClicks", "linkCtr", "linkCpc", "cpm", "frequency"],
    "การตั้งค่า": more,
    ...(kind === "ad"
      ? {
        "ชิ้นงานและการติดตาม": [
          "text",
          "description",
          "cta",
          "identity",
          "url_tags",
          "creative_id",
          ...(allows("Meta Ads") ? ["page", "instagram", "pixel"] : []),
          ...(allows("Google Ads") ? ["asset_type", "path"] : []),
        ],
      }
      : {
        "กำหนดเวลา": ["start_time", "end_time", "timezone", ...(kind === "adset" ? ["schedule"] : [])],
        "งบประมาณและการประมูล": kind === "campaign"
          ? [
            "budget_level",
            "lifetime_budget",
            "budget_remaining",
            "campaign_type",
            "buying_type",
            "special_categories",
            ...(allows("Google Ads") ? ["networks"] : []),
          ]
          : ["budget_level", "bid_amount", "adset_min", "adset_max", "optimization_goal", "billing_event", "attribution", "learning"],
        ...(kind === "adset"
          ? {
            "รายละเอียดกลุ่ม": [
              "age",
              "genders",
              "languages",
              "devices",
              "excluded",
              "interests",
              "behaviors",
              "platforms",
              "expansion",
              ...(allows("Google Ads") ? ["negatives", "themes"] : []),
              ...(allows("ChatGPT Ads") ? ["hints"] : []),
            ],
          }
          : {}),
      }),
  };
}
export function columnKeys(channel, kind, selection, preset = "results") {
  const allowed = Object.values(columnGroups(channel, kind)).flat();
  const clickKeys = ["Google Ads", "ChatGPT Ads"].includes(channel)
    ? { linkClicks: "clicks", linkCtr: "ctr", linkCpc: "cpc", frequency: "cpc" }
    : {};
  const keys = Array.isArray(selection) ? selection : (PRESETS[preset] ?? PRESETS.results).map((k) => clickKeys[k] ?? k);
  return [...new Set(keys.filter((key) => allowed.includes(key)))];
}
export function valuesForNode(node, budget, meta) {
  const p = node.profile ?? {}, card = node.cards[0];
  const field = (key) => printable(key, p[key], node.currency);
  const details = Object.fromEntries(Object.keys(p).filter((k) => Object.hasOwn(PROFILE_FIELDS, k)).map((k) => [k, field(k)]));
  const daily = p.daily_budget ?? (node.kind === "campaign" ? budget?.daily_budget : null);
  const byGroup = node.kind === "campaign" && daily == null && budget?.budget_level === "adset";
  const groups = byGroup ? node.children.filter((n) => n.kind === "adset" && n.status.on !== false) : [];
  const combined = groups.length && groups.every((g) => g.status.on && Number.isFinite(g.profile.daily_budget))
    ? groups.reduce((sum, g) => sum + g.profile.daily_budget, 0)
    : null;
  return {
    ...details,
    id: node.externalId,
    status: node.status.label,
    name: node.name,
    platform: node.platform,
    brand: node.brand,
    parent: node.parent?.name,
    currency: node.currency,
    event: resultName(node),
    objective: field("objective") ?? field("campaign_type") ?? meta?.objective,
    strategy: field("bid_strategy"),
    location: field("location"),
    audience: field("audience") ?? field("interests"),
    placement: field("placements"),
    keywords: field("keywords"),
    context: field("context") ?? field("hints"),
    headline: field("headline") ?? node.asset?.copy?.headline,
    format: field("format") ?? node.asset?.format ?? card?.brief?.format,
    destination: field("destination") ?? node.asset?.destinationUrl,
    daily: daily ?? combined,
    fromGroups: combined != null,
  };
}
export function ledgerRow(node, range, prevRange, budget, meta, monthly) {
  const values = valuesForNode(node, budget, meta);
  const { now: metrics, pct: delta, coverage } = periodPair(node, { range, prevRange });
  const oneDay = isoDay(new Date(range.start)) === isoDay(new Date(Date.parse(range.end) - 1));
  const usage = oneDay && values.daily > 0 && metrics.spend != null ? metrics.spend / values.daily : null;
  return {
    node,
    values: { ...metrics, ...values, usage, budget: monthly },
    delta,
    coverage,
    incomplete: !!metrics.count && (metrics.spend == null || metrics.leads == null),
  };
}
// Use only complete pairs on a single day. Shared campaign budgets never
// enter the adset rows and each currency keeps its own denominator.
export function usageByCurrency(rows) {
  const totals = new Map();
  for (const { values: v } of rows) {
    if (!v.currency || v.usage == null) continue;
    const t = totals.get(v.currency) ?? { currency: v.currency, spend: 0, budget: 0, count: 0 };
    t.spend += v.spend;
    t.budget += v.daily;
    t.count++;
    totals.set(v.currency, t);
  }
  return [...totals.values()];
}
// ยอดใช้ไปรวมแยกสกุลเงิน · แถวที่ไม่รู้ยอดไม่นับเป็นศูนย์
export function spendByCurrency(rows, accountFacts = []) {
  const totals = new Map();
  const group = (currency) => {
    if (!totals.has(currency)) totals.set(currency, { currency, spend: null, unassigned: null, dates: new Set() });
    return totals.get(currency);
  };
  for (const { values: v } of rows) {
    if (!v.currency || v.spend == null) continue;
    const t = group(v.currency);
    t.spend = (t.spend ?? 0) + v.spend;
  }
  // factsToAdCards เลือกข้อมูลที่ละเอียดที่สุดของแต่ละบัญชีและวันให้แล้ว
  for (const card of accountFacts) {
    if (!card.account_level || !Number.isFinite(card.metrics?.spend)) continue;
    const t = group(card.currency ?? "THB");
    t.unassigned = (t.unassigned ?? 0) + card.metrics.spend;
    if (card.fact_date) t.dates.add(card.fact_date);
  }
  return [...totals.values()].map(({ currency, spend, unassigned, dates }) => {
    const days = [...dates].sort();
    const period = !days.length ? null : days.length === daysInclusive(days[0], days.at(-1))
      ? spanText(days[0], days.at(-1)) : `${days.length} วัน`;
    return { currency, spend, unassigned, period };
  });
}
export function sortRows(rows, key, dir) {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a.values[key], y = b.values[key];
    if (x == null || y == null) return x == null && y == null ? a.node.name.localeCompare(b.node.name, "th") : x == null ? 1 : -1;
    return sign *
      (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "th", { numeric: true }));
  });
}
