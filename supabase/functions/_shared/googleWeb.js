import { GOOGLE_ADS_SCOPE } from "./googleOAuth.js";
import { searchStreamUrl } from "./googleAdsReports.js";

// Fixed server-side pairing. Browser input must never select another property or API target.
export const TEAMDEE = {
  customer: "8984193080", property: "531068782", site: "https://team-dee.com/",
  login: "teamdee.marketing@gmail.com", path: "/mkt/web/google",
};
export const REPORT_SCOPES = [GOOGLE_ADS_SCOPE, "https://www.googleapis.com/auth/analytics.readonly", "https://www.googleapis.com/auth/webmasters.readonly"];
export const hasReports = (scopes) => REPORT_SCOPES.every(scope => scopes?.includes(scope));
export function reportRange(days, now = new Date(), optimize = false, endDate = undefined) {
  if (!Number.isInteger(days) || days < 1 || days > 90 ||
    (!optimize && (![7, 14, 28, 90].includes(days) || endDate !== undefined))) throw new Error("INVALID_RANGE");
  const day = (offset) => new Date(+now + 7 * 3600000 - offset * 86400000).toISOString().slice(0, 10);
  const end = endDate === undefined ? day(1) : endDate;
  if (typeof end !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end > day(1) ||
    !Number.isFinite(Date.parse(end)) || new Date(end).toISOString().slice(0, 10) !== end) throw new Error("INVALID_RANGE");
  const offset = (Date.parse(day(0)) - Date.parse(end)) / 86400000;
  // Limit the preceding comparison window as well. Only server-formatted dates enter queries.
  if (offset + 2 * days - 1 > 200) throw new Error("INVALID_RANGE");
  return { startDate: day(offset + days - 1), endDate: day(offset) };
}
const number = (v) => v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v);
const metrics = ["sessions", "activeUsers", "keyEvents"];
const gaRow = (row) => ({
  name: row.dimensionValues?.[0]?.value ?? "",
  ...Object.fromEntries(metrics.map((key, i) => [key, number(row.metricValues?.[i]?.value)])),
});
const searchRow = (row) => ({
  name: row.keys?.[0] ?? "", clicks: number(row.clicks), impressions: number(row.impressions),
  ctr: number(row.ctr), position: number(row.position),
});
const adRow = (row) => {
  const m = row.metrics ?? {};
  return { name: row.campaign?.name ?? row.adGroupCriterion?.keyword?.text ?? "",
    spend: number(m.costMicros) == null ? null : Number(m.costMicros) / 1e6,
    clicks: number(m.clicks), impressions: number(m.impressions), conversions: number(m.conversions) };
};

export async function readReports({ token, days, fetch, optimize = false, now = new Date(), endDate = undefined }) {
  const range = reportRange(days, now, optimize, endDate);
  async function post(url, body) {
    const res = await fetch(url, { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(18000), redirect: "error" });
    if (!res.ok) throw new Error(({401:"RECONNECT",403:"DENIED",429:"QUOTA"})[res.status] || "UNAVAILABLE");
    return res.json();
  }
  async function analytics(dimension) {
    const data = await post("https://analyticsdata.googleapis.com/v1beta/properties/" + TEAMDEE.property + ":runReport", {
      dateRanges: [range], metrics: metrics.map(name => ({name})),
      ...(dimension ? {dimensions: [{name:dimension}], orderBys:[{metric:{metricName:"sessions"},desc:true}], limit:dimension === "sessionGoogleAdsCampaignId" ? "500" : "10"} : {}),
    });
    return (data.rows ?? []).map(gaRow);
  }
  async function search(dimension) {
    const data = await post("https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(TEAMDEE.site) + "/searchAnalytics/query", {
      ...range, type:"web", dataState:"final", rowLimit:10, ...(dimension ? {dimensions:[dimension]} : {}),
    });
    return (data.rows ?? []).map(searchRow);
  }
  async function ads(resource) {
    const field = {customer:"",campaign:"campaign.name, ",keyword_view:"ad_group_criterion.keyword.text, "}[resource];
    const query = "SELECT " + field + "metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM " + resource +
      " WHERE segments.date BETWEEN '" + range.startDate + "' AND '" + range.endDate + "'" +
      (resource === "customer" ? "" : " ORDER BY metrics.cost_micros DESC LIMIT 10");
    const data = await post(searchStreamUrl({customerId:TEAMDEE.customer}), {query});
    return [data].flat().flatMap(batch => (batch.results ?? []).map(adRow));
  }
  // Optimize reads two equal windows. Do not apply a top-N limit to daily facts.
  async function breakdown(keywords = false) {
    const start = keywords ? range.startDate : new Date(Date.parse(range.startDate) - days * 86400000).toISOString().slice(0,10);
    const query = "SELECT campaign.id, campaign.name, campaign.status, " +
      (keywords ? "ad_group_criterion.keyword.text" : "segments.date") +
      ", metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions FROM " +
      (keywords ? "keyword_view" : "campaign") +
      " WHERE segments.date BETWEEN '" + start + "' AND '" + range.endDate + "'" +
      (keywords ? " ORDER BY metrics.cost_micros DESC LIMIT 100" : "");
    const data = await post(searchStreamUrl({customerId:TEAMDEE.customer}), {query});
    return [data].flat().flatMap(batch => (batch.results ?? []).map(row => ({
      ...adRow(row), id:row.campaign?.id, status:row.campaign?.status,
      ...(keywords ? {name:row.adGroupCriterion?.keyword?.text} : {day:row.segments?.date}),
    })));
  }
  // Totals are independent reports, never sums of the top ten rows.
  const jobs = optimize ? {
    daily:breakdown(), keywords:breakdown(true), byCampaign:analytics("sessionGoogleAdsCampaignId"),
    sources:analytics("sessionSourceMedium"), landing:analytics("landingPage"), pages:search("page"),
  } : { ads:ads("customer"), campaigns:ads("campaign"), keywords:ads("keyword_view"),
    ga:analytics(), sources:analytics("sessionSourceMedium"), landing:analytics("landingPage"),
    search:search(), queries:search("query"), pages:search("page") };
  const settled = await Promise.allSettled(Object.values(jobs));
  const result = Object.fromEntries(Object.keys(jobs).map((key,i) => {
    const item = settled[i];
    if (item.status === "fulfilled") return [key,{rows:item.value}];
    const code = item.reason?.message;
    return [key,{error:["DENIED","QUOTA","RECONNECT"].includes(code) ? code : "UNAVAILABLE"}];
  }));
  return {range, result};
}
