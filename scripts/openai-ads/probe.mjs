#!/usr/bin/env node
/* ส่องคำตอบจริงของ OpenAI Advertiser API (ChatGPT Ads) — อาร์ตรันเองในเทอร์มินัล (agent ไม่รัน)
 *   read -s "OPENAI_ADS_API_KEY?วาง key แล้วกด Enter: " && export OPENAI_ADS_API_KEY
 *   node scripts/openai-ads/probe.mjs [--days N]
 *   unset OPENAI_ADS_API_KEY
 * อ่านอย่างเดียว · เขียนเฉพาะ fixture ที่ผ่านตัวปิดรหัสตัวเดียว · ไม่พิมพ์ key · ไม่พิมพ์คำตอบดิบ */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  OPENAI_INSIGHT_FIELDS, OPENAI_LEAD_EVENTS, accountRequest, eventsRequest, fetchOpenAi, insightsRequest, openAiErrorCode,
} from "../../supabase/functions/_shared/openaiAdsReports.js";
import { todayInTimeZone } from "../../supabase/functions/_shared/metaInsights.js";
import { createRedactor } from "./redact.mjs";

const DEFAULT_DAYS = 7;
const MAX_DAYS = 30;
const TOTAL_DAYS = 30;
const MAX_AD_IDS = 2000;
const MAX_PAGES = 50;
const FIXTURE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../tests/fixtures/openai-ads");

export const KEY_HELP = [
  "ไม่พบ OPENAI_ADS_API_KEY — สร้าง key ที่ Ads Manager → Settings → General → API Keys แล้วตั้งในเทอร์มินัลของตัวเอง:",
  "",
  '  read -s "OPENAI_ADS_API_KEY?วาง key แล้วกด Enter: " && export OPENAI_ADS_API_KEY',
  "  node scripts/openai-ads/probe.mjs",
  "  unset OPENAI_ADS_API_KEY",
].join("\n");

export function parseArgs(argv) {
  let days = DEFAULT_DAYS;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] !== "--days") return { error: `ไม่รู้จักตัวเลือก ${argv[i]} — ใช้ได้เฉพาะ --days N` };
    const raw = argv[i + 1];
    i += 1;
    if (raw === undefined || !/^\d+$/.test(raw)) return { error: "--days ต้องเป็นจำนวนเต็มบวก" };
    days = Number(raw);
    if (days < 1 || days > MAX_DAYS) return { error: `--days ต้องอยู่ระหว่าง 1–${MAX_DAYS}` };
  }
  return { days };
}

export function validTimezone(tz) {
  if (typeof tz !== "string" || tz.trim() === "") return null;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return tz; } catch { return null; }
}

export const FIXTURE_FILES = ["meta.json", "account.json", "insights-ad-daily.json", "events-ad-daily.json", "events-total.json", "insights-diagnose.json"];

/** ลบ fixture ทั้งห้าไฟล์ก่อนรัน กันค้างเป็นชุดปนกัน */
export function clearFixtures(dir) {
  for (const name of FIXTURE_FILES) fs.rmSync(path.join(dir, name), { force: true });
}

function shiftDate(date, delta) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

/** N วันเต็มจบที่เมื่อวานตาม timezone ของบัญชี */
export function dateRange({ days, timezone, now = new Date() }) {
  const tz = timezone || "Asia/Bangkok";
  const until = shiftDate(todayInTimeZone(now, tz), -1);
  return { since: shiftDate(until, -(days - 1)), until, timezone: tz, days };
}

export function eventTotal(payload, eventName) {
  let total = 0;
  for (const row of payload?.data ?? []) {
    for (const e of row?.attributed_events ?? []) {
      if (e?.event_name === eventName) total += Number(e.attributed_event_count) || 0;
    }
  }
  return total;
}

export function collectAdIds(rows) {
  return [...new Set(rows.map((r) => r?.ad_id).filter((v) => typeof v === "string" && v !== ""))];
}

const present = (v) => v !== undefined && v !== null && v !== "";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** ด่าน ก–ค — คืนเฉพาะชื่อ field ใน reason ไม่คืนค่าจริง */
export function gateChecks({ account, insightRows, eventRows, insightsIncomplete = null }) {
  const miss = (obj, fields) => fields.filter((f) => !present(obj?.[f]));

  const accMissing = miss(account, ["id", "name", "timezone", "currency_code"]);
  const gateA = { id: "ก", title: "account.json มี id name timezone currency_code", pass: accMissing.length === 0, reason: accMissing.length ? `ขาด ${accMissing.join(", ")}` : "ครบ" };

  let gateB;
  if (insightsIncomplete) {
    gateB = { id: "ข", title: "insights-ad-daily.json", pass: false, reason: insightsIncomplete };
  } else if (!insightRows?.length) {
    gateB = { id: "ข", title: "insights-ad-daily.json", pass: false, reason: "ไม่มีแถวเลย — ให้รันซ้ำด้วย --days 30" };
  } else {
    const bad = new Set();
    for (const r of insightRows) {
      for (const f of ["ad_id", "campaign_id", "ad_group_id", "impressions", "clicks"]) if (!present(r?.[f])) bad.add(f);
      if (!Number.isInteger(r?.start_time)) bad.add("start_time (ต้องเป็นจำนวนเต็ม)");
      if (!present(r?.spend_micros) && !present(r?.spend)) bad.add("spend_micros|spend");
    }
    gateB = { id: "ข", title: "insights-ad-daily.json ทุกแถวมี ad_id campaign_id ad_group_id start_time(int) spend impressions clicks", pass: bad.size === 0, reason: bad.size ? `ขาด/ผิด ${[...bad].join(", ")}` : `ครบทั้ง ${insightRows.length} แถว` };
  }

  let gateC;
  if (!Array.isArray(eventRows)) {
    gateC = { id: "ค", title: "events-ad-daily.json", pass: false, reason: "ไม่มีแถวให้ตรวจ (ข้ามขั้นนี้)" };
  } else if (eventRows.length === 0) {
    gateC = { id: "ค", title: "events-ad-daily.json", pass: false, reason: "ไม่มีแถวเลย — ช่วงนี้ไม่มีเหตุการณ์ ลอง --days 30" };
  } else {
    const bad = new Set();
    for (const r of eventRows) {
      if (!present(r?.entity_id)) bad.add("entity_id");
      if (typeof r?.date !== "string" || !DATE_RE.test(r.date)) bad.add("date (ต้องเป็น YYYY-MM-DD)");
      if (!Array.isArray(r?.attributed_events)) bad.add("attributed_events[]");
      else for (const e of r.attributed_events) {
        if (!present(e?.event_name)) bad.add("event_name");
        if (!present(e?.attributed_event_count)) bad.add("attributed_event_count");
      }
    }
    gateC = { id: "ค", title: "events-ad-daily.json ทุกแถวมี entity_id date(YYYY-MM-DD) attributed_events[]{event_name, attributed_event_count}", pass: bad.size === 0, reason: bad.size ? `ขาด/ผิด ${[...bad].join(", ")}` : `ครบทั้ง ${eventRows.length} แถว` };
  }
  return [gateA, gateB, gateC];
}

// ข้อความ error ที่ปลอดภัย: HTTP error มีแค่ code+status · อย่างอื่นพิมพ์ code/name เท่านั้น
function describeError(error) {
  if (error && typeof error.status === "number") return `${error.code ?? openAiErrorCode(error.status, "")} (HTTP ${error.status})`;
  if (error && error.code === "OPENAI_ENDPOINT_BLOCKED") return "OPENAI_ENDPOINT_BLOCKED";
  return `ติดต่อ API ไม่สำเร็จ (${error?.code ?? error?.name ?? "error"})`;
}

/** ข้อความ error ของ API แบบปลอดภัย: เฉพาะ message/param/code/type · ซ่อน key/โทเคนยาว/หลัง "Bearer " · ไม่พิมพ์ body ดิบ */
export function safeErrorDetail(bodyText) {
  if (typeof bodyText !== "string") return "(ไม่มีเนื้อหา)";
  let parsed;
  try { parsed = JSON.parse(bodyText); } catch { return `(ไม่ใช่ JSON, ${Buffer.byteLength(bodyText)} ไบต์)`; }
  if (parsed === null || typeof parsed !== "object") return `(ไม่ใช่ JSON object, ${Buffer.byteLength(bodyText)} ไบต์)`;
  const scrub = (text) => String(text)
    .replace(/Bearer\s.*/gi, "Bearer [ซ่อน]")
    .replace(/sk-[A-Za-z0-9_-]+/g, "[ซ่อน]")
    .replace(/[A-Za-z0-9_-]{32,}/g, "[ซ่อน]")
    .slice(0, 300);
  const sources = [parsed];
  if (parsed.error && typeof parsed.error === "object" && !Array.isArray(parsed.error)) sources.push(parsed.error);
  if (Array.isArray(parsed.errors)) for (const e of parsed.errors) if (e && typeof e === "object") sources.push(e);
  const parts = [];
  for (const src of sources) {
    for (const key of ["message", "param", "code", "type"]) {
      if (typeof src[key] === "string" || typeof src[key] === "number") parts.push(`${key}=${scrub(src[key])}`);
    }
  }
  return parts.length ? parts.join("; ") : "(ไม่มีข้อความที่อ่านได้)";
}

const DIAG_MINUS = (...names) => OPENAI_INSIGHT_FIELDS.filter((f) => !names.includes(f));
const DIAG_FLAT = ["campaign_id", "campaign_name", "ad_group_id", "ad_group_name", "ad_id", "ad_name", "readable_time", "impressions", "clicks", "spend"];
export const DIAG_VARIANTS = [
  { name: "A", note: "ตามจริง 1 วัน", fields: OPENAI_INSIGHT_FIELDS },
  { name: "B", note: "ไม่มี attribution 3 ตัว", fields: OPENAI_INSIGHT_FIELDS, noAttribution: true },
  { name: "C", note: "ไม่มี spend_micros", fields: DIAG_MINUS("spend_micros") },
  { name: "D", note: "ไม่มี reach", fields: DIAG_MINUS("reach") },
  { name: "E", note: "ไม่มี start_time", fields: DIAG_MINUS("start_time") },
  { name: "F", note: "ไม่มีทั้งสาม", fields: DIAG_MINUS("spend_micros", "reach", "start_time") },
  { name: "G", note: "ชุดแบนขั้นต่ำ", fields: DIAG_FLAT },
  { name: "H", note: "ชื่อ canonical มีจุด", fields: ["campaign.id", "campaign.name", "ad_group.id", "ad_group.name", "ad.id", "ad.name", "metadata.readable_time", "ad.impressions", "ad.clicks", "ad.spend", "ad.spend_micros"] },
  { name: "I", note: "G + ad_spend_micros", fields: [...DIAG_FLAT, "ad_spend_micros"] },
];
const ATTRIBUTION_PARAMS = ["attribution_window_days", "view_through_attribution_window_days", "attribution_time_basis"];

/** สร้างคำขอตัวแปรจาก insightsRequest — path/host เดิม · ช่วง = วันสุดท้ายวันเดียว · limit=1 */
export function diagnoseRequest(range, variant) {
  const base = insightsRequest({ ...range, since: range.until, limit: 1 });
  const url = new URL(base.url);
  url.searchParams.delete("fields[]");
  for (const f of variant.fields) url.searchParams.append("fields[]", f);
  if (variant.noAttribution) for (const k of ATTRIBUTION_PARAMS) url.searchParams.delete(k);
  return { ...base, url: url.toString() };
}

/** deps: { apiKey, fetch, sleep, write(name, value), log(line), now } — write รับค่าดิบ แล้วปิดรหัสก่อนส่งต่อ */
export async function runProbe({ days }, deps) {
  const { apiKey, fetch, sleep, log, now = new Date() } = deps;
  const redact = createRedactor(); // ตัวเดียวทุกไฟล์
  const write = (name, value) => deps.write(name, redact(value));
  // เก็บ body ของ response ที่ไม่ ok ครั้งล่าสุด (clone ก่อน fetchOpenAi อ่าน) — พิมพ์ผ่าน safeErrorDetail เท่านั้น
  const capture = { body: null };
  const capturingFetch = async (url, init) => {
    const response = await fetch(url, init);
    if (!response.ok) {
      capture.body = null;
      try { capture.body = typeof response.clone === "function" ? await response.clone().text() : null; } catch { /* ไม่มี body */ }
    }
    return response;
  };
  const call = (request) => fetchOpenAi(request, { apiKey, fetch: capturingFetch, sleep });
  const logDetail = (error) => {
    if (typeof error?.status === "number" && error.status >= 400 && error.status < 500) log(`  เหตุผลจาก API: ${safeErrorDetail(capture.body)}`);
  };

  // 1) บัญชี
  let account;
  try {
    const { payload } = await call(accountRequest());
    account = payload?.data && !Array.isArray(payload.data) && typeof payload.data === "object" ? payload.data : payload;
  } catch (error) {
    log(`ดึงบัญชีไม่ได้: ${describeError(error)}`);
    logDetail(error);
    return 1;
  }
  let timezone = validTimezone(account?.timezone);
  if (!timezone) {
    if (present(account?.timezone)) log("หมายเหตุ: timezone ของบัญชีใช้ไม่ได้ — ใช้ Asia/Bangkok แทน");
    timezone = "Asia/Bangkok";
  }
  const range = dateRange({ days, timezone, now });
  log(`ช่วงที่ส่อง: ${range.since} → ${range.until} (${range.days} วัน · ${range.timezone})`);
  write("account.json", account);
  write("meta.json", range);

  // บันได diagnose: ใช้เมื่อ insights ตอบ 400 — ลองทีละตัวแปรแล้วหยุด
  async function diagnose(r) {
    log("\nบันไดตรวจ insights (วันสุดท้ายวันเดียว · limit=1)");
    const passed = [];
    let first = null;
    for (const variant of DIAG_VARIANTS) {
      capture.body = null;
      try {
        const { payload } = await call(diagnoseRequest(r, variant));
        passed.push(variant.name);
        first ??= { variant, payload };
        log(`  ${variant.name} (${variant.note}) → ผ่าน`);
      } catch (error) {
        log(`  ${variant.name} (${variant.note}) → ไม่ผ่าน (${error?.status ?? error?.code ?? "error"}) ${typeof error?.status === "number" ? safeErrorDetail(capture.body) : ""}`.trimEnd());
      }
    }
    log(`ตัวที่ผ่าน: ${passed.length ? passed.join(", ") : "(ไม่มี)"}`);
    if (first) {
      const red = redact(first.payload);
      const marker = { variant: first.variant.name, fields: first.variant.fields };
      deps.write("insights-diagnose.json", red !== null && typeof red === "object" && !Array.isArray(red) ? { ...red, _probe: marker } : { payload: red, _probe: marker });
    }
    return 0;
  }

  // 2) insights ไล่หน้าจนหมด
  const insightRows = [];
  let firstPage = null;
  let pages = 0;
  let pagingProblem = null;
  try {
    let after = null;
    for (;;) {
      const { payload } = await call(insightsRequest({ ...range, after }));
      pages += 1;
      firstPage ??= payload;
      insightRows.push(...(Array.isArray(payload?.data) ? payload.data : []));
      if (payload?.has_more !== true) break;
      if (typeof payload.last_id !== "string" || payload.last_id === "") {
        pagingProblem = "แบ่งหน้าไม่จบ: has_more แต่ไม่มี last_id";
        break;
      }
      if (pages >= MAX_PAGES) {
        pagingProblem = `แบ่งหน้าไม่จบ: ครบ ${MAX_PAGES} หน้าแล้วยังมี has_more`;
        break;
      }
      after = payload.last_id;
    }
  } catch (error) {
    log(`ดึง insights ไม่ได้: ${describeError(error)}`);
    logDetail(error);
    if (error?.status === 400) return diagnose(range);
    return 1;
  }
  write("insights-ad-daily.json", { ...(firstPage ?? {}), data: insightRows, _probe: { pages } });
  if (pagingProblem) log(pagingProblem);
  log(`insights: ${insightRows.length} แถว`);

  // 3) เหตุการณ์รายวันของ lead_created ตาม ad_id ที่เจอ
  const adIds = collectAdIds(insightRows);
  let eventRows = null;
  if (adIds.length === 0) {
    deps.write("events-ad-daily.json", { _probe: { skipped: "no ads" } });
    log("เหตุการณ์รายวัน: ข้าม (ไม่มีโฆษณาในช่วงนี้)");
  } else if (adIds.length > MAX_AD_IDS) {
    deps.write("events-ad-daily.json", { _probe: { skipped: "too many ads" } });
    log(`เหตุการณ์รายวัน: ข้าม (โฆษณา ${adIds.length} ตัว เกิน ${MAX_AD_IDS})`);
  } else {
    try {
      const { payload } = await call(eventsRequest({ ...range, eventName: "lead_created", adIds, daily: true }));
      eventRows = Array.isArray(payload?.data) ? payload.data : [];
      if (payload?.has_more === true) log("คำเตือน: เหตุการณ์รายวันมี has_more=true — ข้อมูลอาจไม่ครบ (ด่านข้อ ค อาจไม่ครบ)");
      write("events-ad-daily.json", payload);
      log(`เหตุการณ์รายวัน: ${eventRows.length} แถว`);
    } catch (error) {
      deps.write("events-ad-daily.json", { _probe: { skipped: error?.code ?? "error" } });
      log(`เหตุการณ์รายวัน: ข้าม — ${describeError(error)}${error?.status === 413 ? " (ข้อมูลใหญ่เกิน)" : ""}`);
    }
  }

  // 4) เหตุการณ์รวม 30 วัน ทีละชื่อ
  const totalRange = dateRange({ days: TOTAL_DAYS, timezone: range.timezone, now });
  const totals = {};
  const lines = [];
  for (const eventName of OPENAI_LEAD_EVENTS) {
    try {
      const { payload } = await call(eventsRequest({ ...totalRange, eventName, daily: false }));
      totals[eventName] = redact(payload);
      if (payload?.has_more === true) log(`คำเตือน: ${eventName} มี has_more=true — ยอดรวม 30 วันอาจไม่ครบ`);
      lines.push(`  ${eventName} → ${eventTotal(payload, eventName)}`);
    } catch (error) {
      if (error?.status === 400) {
        totals[eventName] = { _probe: { unknown: true } };
        lines.push(`  ${eventName} → บัญชีไม่รู้จัก`);
      } else {
        totals[eventName] = { _probe: { error: error?.code ?? "error" } };
        lines.push(`  ${eventName} → ดึงไม่ได้: ${describeError(error)}`);
      }
    }
  }
  deps.write("events-total.json", { range: { since: totalRange.since, until: totalRange.until }, events: totals });
  log(`\nยอดเหตุการณ์รวม ${TOTAL_DAYS} วัน (${totalRange.since} → ${totalRange.until})`);
  for (const line of lines) log(line);

  // 5) ด่าน ก–ค
  log("\nผลด่าน");
  for (const g of gateChecks({ account, insightRows, eventRows, insightsIncomplete: pagingProblem })) {
    log(`  ข้อ ${g.id}: ${g.pass ? "ผ่าน" : "ไม่ผ่าน"} — ${g.reason}`);
  }
  const fallback = redact.fallbackKeys();
  if (fallback.length) log(`\nฟิลด์ข้อความที่ถูกปิดแบบกันไว้ก่อน: ${fallback.join(", ")}`);
  const unknownIds = redact.unknownIdPrefixKeys();
  if (unknownIds.length) log(`รหัสที่ prefix ไม่รู้จัก: ${unknownIds.join(", ")}`);
  log("\nข้อ ง (เคาะ leadEvent จากตารางข้างบน) และข้อ จ (grep \"sk-\" tests/fixtures/openai-ads) ให้ตรวจเอง");
  return 0;
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.error) {
    console.error(parsed.error);
    process.exit(1);
  }
  const apiKey = process.env.OPENAI_ADS_API_KEY;
  if (!apiKey) {
    console.error(KEY_HELP);
    process.exit(1);
  }
  fs.mkdirSync(FIXTURE_DIR, { recursive: true });
  clearFixtures(FIXTURE_DIR);
  const code = await runProbe(parsed, {
    apiKey,
    fetch: globalThis.fetch,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    write: (name, value) => fs.writeFileSync(path.join(FIXTURE_DIR, name), `${JSON.stringify(value, null, 2)}\n`),
    log: (line) => console.log(line),
  });
  process.exit(code);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`พังโดยไม่คาดคิด (${error?.code ?? error?.name ?? "error"})`);
    process.exit(1);
  });
}
