/* OpenAI Advertiser API (ChatGPT Ads) — คำขอและตัวยิงแบบอ่านอย่างเดียว
 * ออฟไลน์ล้วน: ไม่แตะ DB · fetch/sleep ส่งเข้ามา · ยิงได้เฉพาะ 3 endpoint ใน OPENAI_ALLOWED */

import { todayInTimeZone } from "./metaInsights.js";

export const OPENAI_ADS_BASE = "https://api.ads.openai.com/v1";
export const OPENAI_ALLOWED = Object.freeze(["GET /ad_account", "GET /ad_account/insights", "POST /conversions/insights"]);
/* conversions = ยอดแบบคอลัมน์ Conversions ของ Ads Manager (อาร์ตเคาะ 10 ธ.ค. 69) — รวม 3 เหตุการณ์ข้างล่าง ไม่รวม page_viewed
   เช็กกับ Ads Manager แล้ว: ต.ค. 0 · พ.ย. 5 · 3–9 ธ.ค. 10 (= LINE 9 + Lead 1) */
export const OPENAI_CONVERSION_EVENTS = Object.freeze(["lead_created", "contact_line_clicked", "contact_phone_clicked"]);
export const OPENAI_LEAD_EVENTS = [...OPENAI_CONVERSION_EVENTS, "conversions"];
/** ชื่อเหตุการณ์ pixel จริงที่ต้องขอ/นับ สำหรับค่า leadEvent หนึ่งค่า */
export const openAiEventNames = (eventName) => (eventName === "conversions" ? [...OPENAI_CONVERSION_EVENTS] : [eventName]);
export const DEFAULT_OPENAI_LEAD_EVENT = "lead_created";
export const OPENAI_ATTRIBUTION = "30d_click_1d_view";
// ด่าน probe 10 ธ.ค.: API ปฏิเสธ start_time ใน fields (400) แต่ส่ง start_time/end_time กลับมาในทุกแถวเอง
export const OPENAI_INSIGHT_FIELDS = [
  "campaign_id", "campaign_name", "ad_group_id", "ad_group_name", "ad_id", "ad_name",
  "readable_time", "impressions", "clicks", "spend", "spend_micros", "reach",
];

export const ATTRIBUTION_WINDOW_DAYS = 30;
const VIEW_THROUGH_WINDOW_DAYS = 1;
const ATTRIBUTION_TIME_BASIS = "ad_event_time";

function isRealDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function timeRange({ since, until, timezone }) {
  if (!isRealDate(since) || !isRealDate(until)) throw new Error("ช่วงวันที่ต้องเป็น YYYY-MM-DD ที่มีจริง");
  if (since > until) throw new Error("since ต้องไม่เกิน until");
  if (typeof timezone !== "string" || timezone.trim() === "") throw new Error("ต้องระบุ timezone");
  return JSON.stringify({ type: "date_range", since, until, timezone });
}

export function accountRequest() {
  return { method: "GET", path: "/ad_account", url: `${OPENAI_ADS_BASE}/ad_account` };
}

export function insightsRequest({ since, until, timezone, after = null, limit = 2000 }) {
  const params = new URLSearchParams();
  params.set("aggregation_level", "ad");
  params.set("time_granularity", "daily");
  params.append("time_ranges[]", timeRange({ since, until, timezone }));
  for (const field of OPENAI_INSIGHT_FIELDS) params.append("fields[]", field);
  params.set("limit", String(limit));
  params.set("attribution_window_days", String(ATTRIBUTION_WINDOW_DAYS));
  params.set("view_through_attribution_window_days", String(VIEW_THROUGH_WINDOW_DAYS));
  params.set("attribution_time_basis", ATTRIBUTION_TIME_BASIS);
  if (after) params.set("after", after);
  const path = "/ad_account/insights";
  return { method: "GET", path, url: `${OPENAI_ADS_BASE}${path}?${params.toString()}` };
}

export function eventsRequest({ since, until, timezone, eventName, adIds = null, daily = true }) {
  if (!OPENAI_LEAD_EVENTS.includes(eventName)) throw new Error("eventName ไม่อยู่ในรายการที่รองรับ");
  if (adIds !== null && (!Array.isArray(adIds) || adIds.length === 0)) throw new Error("adIds ต้องเป็นอาเรย์ที่ไม่ว่าง");
  const body = {
    aggregation_level: "ad",
    time_granularity: daily ? "daily" : "none",
    time_ranges: [timeRange({ since, until, timezone })],
    include: ["attributed_events"],
    event_names: openAiEventNames(eventName),
    attribution_time_basis: ATTRIBUTION_TIME_BASIS,
    attribution_window_days: ATTRIBUTION_WINDOW_DAYS,
    view_through_attribution_window_days: VIEW_THROUGH_WINDOW_DAYS,
    group_by_entity: Boolean(adIds),
  };
  if (adIds) body.entity_ids = adIds;
  const path = "/conversions/insights";
  return { method: "POST", path, url: `${OPENAI_ADS_BASE}${path}`, body };
}

export function openAiErrorCode(status, path) {
  if (status === 401) return "OPENAI_KEY_INVALID";
  if (status === 403) return "OPENAI_NOT_PERMITTED";
  if (status === 413) return "OPENAI_REPORT_TOO_LARGE";
  if (status === 429) return "OPENAI_RATE_LIMIT";
  if (status === 400 && path === "/conversions/insights") return "OPENAI_EVENT_UNKNOWN";
  if (status >= 500) return "OPENAI_UNAVAILABLE";
  return "OPENAI_ERROR";
}

export function isRetryableOpenAiError(status) {
  return status === 429 || status >= 500;
}

// error มีเฉพาะ code กับ status — ไม่ใส่ key/ข้อความจากฝั่งปลายทาง
function openAiError(code, status) {
  return Object.assign(new Error(code), { code, status });
}

// ---- ตัวแปลงแถว + ตัวนับเหตุการณ์ (ออฟไลน์ล้วน) ----

function reportError(code) {
  return Object.assign(new Error(code), { code });
}

const finiteOrNull = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);

export function accountFromPayload(payload) {
  const id = payload?.id;
  if (typeof id !== "string" || id === "") throw reportError("OPENAI_RESPONSE_INVALID");
  const currency = typeof payload.currency_code === "string" && /^[A-Z]{3}$/.test(payload.currency_code) ? payload.currency_code : "THB";
  const tz = typeof payload.timezone === "string" && payload.timezone.trim() !== "" ? payload.timezone : "Asia/Bangkok";
  return { id, name: payload.name ?? payload.account_name ?? "", currency, timezone: tz, status: payload.status ?? "" };
}

export function normalizeOpenAiRow(row, { timezone = "Asia/Bangkok" } = {}) {
  const adId = row?.ad_id;
  if (typeof adId !== "string" || adId === "") throw reportError("OPENAI_ROW_INVALID");
  if (typeof row.start_time !== "number" || !Number.isFinite(row.start_time)) throw reportError("OPENAI_ROW_INVALID");
  let factDate;
  try {
    factDate = todayInTimeZone(new Date(row.start_time * 1000), timezone);
  } catch {
    throw reportError("OPENAI_ROW_INVALID");
  }
  if (typeof row.readable_time === "string" && row.readable_time !== "" && row.readable_time !== factDate) {
    throw reportError("OPENAI_ROW_INVALID");
  }
  const micros = finiteOrNull(row.spend_micros);
  const spend = micros !== null ? Math.round((micros / 1e6) * 1e4) / 1e4 : finiteOrNull(row.spend);
  return {
    fact_date: factDate,
    level: "ad",
    campaign_id: row.campaign_id ?? null,
    campaign_name: row.campaign_name ?? null,
    ad_group_id: row.ad_group_id ?? null,
    ad_group_name: row.ad_group_name ?? null,
    ad_id: adId,
    ad_name: row.ad_name ?? null,
    spend,
    impressions: finiteOrNull(row.impressions),
    reach: finiteOrNull(row.reach),
    clicks: finiteOrNull(row.clicks),
    link_clicks: null,
    leads: 0,
    attributed_conversions: null,
    attributed_value: null,
    attribution_window: OPENAI_ATTRIBUTION,
  };
}

export function eventCounts(payload, eventName) {
  const counts = new Map();
  const names = new Set(openAiEventNames(eventName));
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  for (const outer of rows) {
    const key = `${outer?.entity_id}|${outer?.date}`;
    for (const event of Array.isArray(outer?.attributed_events) ? outer.attributed_events : []) {
      if (!names.has(event?.event_name)) continue;
      const n = event.attributed_event_count;
      if (typeof n !== "number" || !Number.isFinite(n)) throw reportError("OPENAI_RESPONSE_INVALID");
      counts.set(key, (counts.get(key) ?? 0) + n);
    }
  }
  return counts;
}

export function applyEventCounts(facts, counts) {
  return facts.map((fact) => ({ ...fact, leads: counts.get(`${fact.ad_id}|${fact.fact_date}`) ?? 0 }));
}

function allowed(request) {
  const { method, path, url } = request ?? {};
  if (!OPENAI_ALLOWED.includes(`${method} ${path}`)) return false;
  const prefix = `${OPENAI_ADS_BASE}${path}`;
  if (typeof url !== "string" || !url.startsWith(prefix)) return false;
  const next = url.charAt(prefix.length);
  return next === "" || next === "?";
}

export async function fetchOpenAi(request, { apiKey, fetch, sleep, maxRetries = 4, baseDelayMs = 2000, maxDelayMs = 60_000 }) {
  if (!allowed(request)) throw openAiError("OPENAI_ENDPOINT_BLOCKED", null);
  const headers = { Authorization: `Bearer ${apiKey}` };
  const init = { method: request.method, headers, redirect: "error" };
  if (request.method === "POST") {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(request.body ?? {});
  }
  let retries = 0;
  for (;;) {
    const response = await fetch(request.url, init);
    if (response.ok) return { payload: await response.json(), retries };
    const code = openAiErrorCode(response.status, request.path);
    if (!isRetryableOpenAiError(response.status) || retries >= maxRetries) throw openAiError(code, response.status);
    await sleep(Math.min(baseDelayMs * 2 ** retries, maxDelayMs));
    retries += 1;
  }
}
