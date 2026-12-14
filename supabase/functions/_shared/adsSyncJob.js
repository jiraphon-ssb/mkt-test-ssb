/* งาน sync ของ Meta หนึ่งบัญชี (ไม่แตะฐานข้อมูล) — Edge Function ads-sync เรียกแล้วค่อยเขียนผ่าน RPC
   เทสใน tests/adsSyncJob.test.js */
import { DEFAULT_LEAD_EVENT, buildInsightsUrl, chunkRange, dedupeFacts, fetchAllPages, normalizeInsightRow, summarizeFacts, syncError } from "./metaInsights.js";
import {
  DEFAULT_OPENAI_LEAD_EVENT, OPENAI_LEAD_EVENTS, applyEventCounts, eventCounts, eventsRequest, fetchOpenAi, insightsRequest, normalizeOpenAiRow,
} from "./openaiAdsReports.js";
import { fetchSearchStream, gaqlDailyAds, normalizeGoogleRow, searchStreamUrl } from "./googleAdsReports.js";

export function pickSyncMode(requested, connection = {}) {
  const mode = requested ?? "auto";
  if (mode === "auto") return connection.last_success_at ? "incremental" : "backfill";
  if (mode === "incremental" || mode === "backfill") return mode;
  throw syncError("SYNC_MODE_INVALID");
}

export async function collectMetaFacts({ accountId, from, to, config = {}, version, token, fetch, sleep, chunkDays = 7 }) {
  const leadEvent = config.leadEvent || DEFAULT_LEAD_EVENT;
  const facts = [];
  let pages = 0, retries = 0, rowsRead = 0;
  for (const part of chunkRange(from, to, chunkDays)) {
    const url = buildInsightsUrl({ version, accountId, from: part.from, to: part.to, attribution: config.attribution });
    const result = await fetchAllPages(url, { fetch, token, sleep });
    pages += result.pages; retries += result.retries; rowsRead += result.rows.length;
    for (const row of result.rows) {
      const fact = normalizeInsightRow(row, { leadEvent, attribution: config.attribution });
      if (fact.fact_date < part.from || fact.fact_date > part.to) throw syncError("INSIGHT_ROW_INVALID", "outside range");
      facts.push(fact);
    }
  }
  const { rows, duplicates } = dedupeFacts(facts);
  // ads_replace_daily_facts persists the event in the run summary, alongside the replaced facts.
  return { facts: rows, summary: { ...summarizeFacts(rows), rowsRead, pages, retries, duplicates, leadEvent } };
}

/**
 * ดึงค่าแอด Google Ads หนึ่งบัญชี — โครงเดียวกับ collectMetaFacts ให้ ads-sync เรียกสลับกันได้
 * accessToken เป็นของสดที่ขอมาจาก refresh token ก่อนเรียก (Google ให้อายุ 1 ชม.)
 */
export async function collectGoogleFacts({ customerId, from, to, config = {}, accessToken, loginCustomerId = null, fetch, sleep, chunkDays = 7, importedDays = new Set() }) {
  const facts = [];
  let requests = 0, retries = 0, rowsRead = 0;
  for (const part of chunkRange(from, to, chunkDays)) {
    const query = gaqlDailyAds({ since: part.from, until: part.to });
    const result = await fetchSearchStream({ url: searchStreamUrl({ customerId }), query, accessToken, loginCustomerId, fetch, sleep });
    requests += 1; retries += result.retries;
    for (const batch of result.batches) {
      for (const row of batch?.results ?? []) {
        rowsRead += 1;
        const fact = normalizeGoogleRow(row, { attribution: config.attribution });
        // Google ส่งวันนอกช่วงที่ขอมาไม่ได้ ถ้าเจอแปลว่าเข้าใจผลลัพธ์ผิด — หยุดดีกว่าเขียนของที่อธิบายไม่ได้
        if (fact.fact_date < part.from || fact.fact_date > part.to) throw syncError("GOOGLE_ROW_INVALID", "outside range");
        // Preserve historic account-level CSV totals. The platform sums both levels.
        if (!importedDays.has(fact.fact_date)) facts.push(fact);
      }
    }
  }
  const { rows, duplicates } = dedupeFacts(facts);
  return { facts: rows, summary: { ...summarizeFacts(rows), rowsRead, pages: requests, retries, duplicates } };
}

export const API_SYNC_PROVIDERS = ["meta", "google", "openai"];

/* ตัวกรองผลว่างของ provider — OpenAI นับเฉพาะแถวระดับโฆษณาที่มียอดใช้จ่าย */
export const emptyResultFilter = (provider) => (provider === "openai" ? "level.eq.ad,spend.gt.0" : null);

// Only explicitly recognized database guard failures are safe to report to the client.
export function syncWriteCode(error) {
  if (error?.code === "P0001" && ["SYNC_EMPTY_RESULT", "SYNC_PARTIAL_RESULT"].includes(error.message)) {
    return error.message;
  }
  return "SYNC_WRITE_FAILED";
}

const DAY_MS = 86_400_000;
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const daysBetween = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;

const openAiSyncError = (code) => Object.assign(new Error(code), { code });

/* ขอจำนวนเหตุการณ์ — 413 แล้วผ่าครึ่งช่วงวันก่อน เหลือ 1 วันค่อยผ่าครึ่งรายการ ad_id · error อื่นโยนต่อทันที */
async function fetchEventCounts({ from, to, adIds, eventName, timezone, apiKey, fetch, sleep, tally }) {
  try {
    const { payload, retries } = await fetchOpenAi(eventsRequest({ since: from, until: to, timezone, eventName, adIds, daily: true }), { apiKey, fetch, sleep });
    tally.retries += retries;
    if (!Array.isArray(payload?.data)) throw openAiSyncError("OPENAI_RESPONSE_INVALID");
    return eventCounts(payload, eventName);
  } catch (error) {
    if (error?.code !== "OPENAI_REPORT_TOO_LARGE") throw error;
    const span = daysBetween(from, to);
    let parts;
    if (span > 1) {
      const mid = addDays(from, Math.ceil(span / 2) - 1);
      parts = [{ from, to: mid, adIds }, { from: addDays(mid, 1), to, adIds }];
    } else if (adIds.length > 1) {
      const half = Math.ceil(adIds.length / 2);
      parts = [{ from, to, adIds: adIds.slice(0, half) }, { from, to, adIds: adIds.slice(half) }];
    } else throw error;
    const merged = new Map();
    for (const part of parts) {
      const counts = await fetchEventCounts({ ...part, eventName, timezone, apiKey, fetch, sleep, tally });
      for (const [key, n] of counts) merged.set(key, (merged.get(key) ?? 0) + n);
    }
    return merged;
  }
}

/**
 * ดึงค่าแอด ChatGPT Ads หนึ่งบัญชี — insights (ไล่หน้า) + เหตุการณ์ pixel เป็น leads
 * ล้มที่ไหนโยนทั้งรอบ ไม่คืนผลครึ่งเดียว
 */
export async function collectOpenAiFacts({ apiKey, from, to, timezone = "Asia/Bangkok", config = {}, fetch, sleep, chunkDays = 7, maxPages = 50 }) {
  const leadEvent = OPENAI_LEAD_EVENTS.includes(config?.leadEvent) ? config.leadEvent : DEFAULT_OPENAI_LEAD_EVENT;
  const facts = [];
  const tally = { retries: 0 };
  let pages = 0, rowsRead = 0, unmatchedLeads = 0, coverage = null;
  for (const part of chunkRange(from, to, chunkDays)) {
    // 1) ไล่หน้า insights
    const rows = [];
    let after = null, done = false;
    for (let page = 0; page < maxPages && !done; page += 1) {
      const { payload, retries } = await fetchOpenAi(insightsRequest({ since: part.from, until: part.to, timezone, after }), { apiKey, fetch, sleep });
      pages += 1; tally.retries += retries;
      if (!Array.isArray(payload?.data)) throw openAiSyncError("OPENAI_RESPONSE_INVALID");
      rows.push(...payload.data);
      coverage = payload.coverage ?? null;
      if (payload.has_more === true) {
        if (typeof payload.last_id !== "string" || payload.last_id === "") throw openAiSyncError("OPENAI_RESPONSE_INVALID");
        after = payload.last_id;
      } else done = true;
    }
    if (!done) throw openAiSyncError("OPENAI_RESPONSE_INVALID");
    rowsRead += rows.length;
    // 2) แปลงทุกแถว
    const chunk = rows.map((row) => {
      const fact = normalizeOpenAiRow(row, { timezone });
      if (fact.fact_date < part.from || fact.fact_date > part.to) throw openAiSyncError("OPENAI_ROW_INVALID");
      return fact;
    });
    // 3) ไม่มีแถว → ไม่ขอเหตุการณ์
    if (chunk.length === 0) continue;
    // 4-6) เหตุการณ์ด้วย ad_id ไม่ซ้ำของก้อน
    const adIds = [...new Set(chunk.map((f) => f.ad_id))];
    const counts = await fetchEventCounts({ from: part.from, to: part.to, adIds, eventName: leadEvent, timezone, apiKey, fetch, sleep, tally });
    const keys = new Set(chunk.map((f) => `${f.ad_id}|${f.fact_date}`));
    for (const [key, n] of counts) if (n > 0 && !keys.has(key)) unmatchedLeads += n;
    if (unmatchedLeads > 0) throw syncError("SYNC_PARTIAL_RESULT", "Unmatched conversion events");
    facts.push(...applyEventCounts(chunk, counts));
  }
  const { rows, duplicates } = dedupeFacts(facts);
  return { facts: rows, summary: { ...summarizeFacts(rows), rowsRead, pages, retries: tally.retries, duplicates, leadEvent, coverage, unmatchedLeads } };
}

export const SYNC_PUBLIC_CODES = new Set([
  "AUTH_REQUIRED", "TEAM_LEAD_REQUIRED", "METHOD_NOT_ALLOWED", "CONNECTION_ID_REQUIRED", "CONNECTION_NOT_FOUND", "CONNECTION_NOT_READY",
  "AUTHORIZATION_NOT_READY", "PROVIDER_NOT_SUPPORTED", "SYNC_ALREADY_RUNNING", "SYNC_MODE_INVALID", "SYNC_RANGE_INVALID",
  "ACCOUNT_ID_INVALID", "GRAPH_VERSION_INVALID", "INSIGHT_ROW_INVALID",
  "META_RATE_LIMIT", "META_TOKEN_INVALID", "META_PERMISSION", "META_TEMPORARY", "META_API_ERROR",
  "META_PAGING_INVALID", "META_TOO_MANY_PAGES", "META_RESPONSE_INVALID", "SYNC_WRITE_FAILED", "SYNC_EMPTY_RESULT", "RECONCILE_FAILED", "CREATIVE_SYNC_FAILED", "CURSOR_INVALID", "META_TOO_MUCH_DATA", "AD_ID_INVALID", "AD_NOT_FOUND", "PREVIEW_FORMAT_INVALID", "PREVIEW_UNAVAILABLE",
  "SYNC_PARTIAL_RESULT",
  "BUDGET_SYNC_FAILED",   // งบแคมเปญ (หน้า Optimize) ดึง/เขียนไม่ได้ — ค่าแอดยังสำเร็จ
  // Google Ads — รหัสที่หน้าจอแปลเป็นคำไทยได้ ไม่โยน payload ดิบขึ้นจอ
  "GOOGLE_ROW_INVALID", "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION", "QUOTA_EXCEEDED", "GOOGLE_UNAVAILABLE", "GOOGLE_ERROR", "NOT_PERMITTED", "TOKEN_EXPIRED", "GOOGLE_MANAGER_ACCOUNT",
  // ChatGPT Ads (OpenAI)
  "OPENAI_KEY_INVALID", "OPENAI_NOT_PERMITTED", "OPENAI_RATE_LIMIT", "OPENAI_UNAVAILABLE", "OPENAI_REPORT_TOO_LARGE", "OPENAI_EVENT_UNKNOWN",
  "OPENAI_ROW_INVALID", "OPENAI_RESPONSE_INVALID", "OPENAI_ERROR", "OPENAI_ENDPOINT_BLOCKED", "TOKEN_PROVIDER_MISMATCH",
]);

export function publicSyncCode(error, fallback = "SYNC_FAILED") {
  const code = error?.code ?? (error instanceof Error ? error.message : String(error ?? ""));
  return SYNC_PUBLIC_CODES.has(code) ? code : fallback;
}

/* token หมดอายุ = สถานะ expired (ให้หน้าจอชวนต่อใหม่) ไม่ใช่ error ทั่วไปที่ชวนให้ไปไล่บั๊ก */
/* key ของ ChatGPT Ads ตาย (401) = ตี authorization ว่า expired ด้วย — ไม่งั้น liveTeamAccounts ยังเลือก key นี้
   (ของผู้บันทึกได้ก่อน) แล้วการบันทึกการผูกล้มทั้งก้อนซ้ำทุกครั้ง · วาง key ใหม่ = upsert กลับเป็น connected */
export const authorizationFailureStatus = (code) => (code === "OPENAI_KEY_INVALID" ? "expired" : null);

export const syncFailureStatus = (code) => code === "META_TOKEN_INVALID" || code === "TOKEN_EXPIRED" || code === "OPENAI_KEY_INVALID" ? "expired" : "error";
