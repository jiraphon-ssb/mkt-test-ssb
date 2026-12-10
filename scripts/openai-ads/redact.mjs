/* ตัวปิดรหัสของ fixture OpenAI Ads — ตัวเดียวใช้กับทุกไฟล์ ค่าเดิมได้ค่าแทนเดิมเสมอ
 * id (string/ตัวเลข/อาเรย์) → <prefix>_<ลำดับ> · name → "<key> <ลำดับ>" · url/link → https://example.test/<ลำดับ>
 * ข้อความอื่นทั้งหมดถูกปิดเป็น "<key> <ลำดับ>" (allowlist) ยกเว้น key ใน SAFE_KEYS หรือค่าที่เป็นวันที่/เวลา/ตัวเลข
 * ตัวเลข/boolean/null ไม่แตะ (ยกเว้นตัวเลขใต้ key แบบ id) · redact.fallbackKeys() คืน "ชื่อ key" ที่ตกถึงด่านสุดท้าย (ไม่คืนค่า) */

const NAME_KEYS = new Set(["name", "ad_title", "ad_copy"]);
const SAFE_KEYS = new Set([
  "event_name", "event_names", "timezone", "currency_code", "status", "date", "readable_time", "object", "type",
  "time_granularity", "aggregation_level", "attribution_time_basis", "level",
]);
const URL_SEGMENTS = new Set(["url", "urls", "link", "links"]);
const DATE_LIKE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}(:\d{2}(:\d{2}(\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
const ID_PREFIXES = new Set([
  "adacct", "acct", "act", "cmpn", "cmp", "camp", "campaign", "adgrp", "adgroup", "ag", "ad", "ads", "adset", "cr", "crtv",
  "creative", "px", "pixel", "evt", "ev", "event", "conv", "row", "biz", "org", "user", "usr",
]);
const PII_SEGMENTS = new Set(["phone", "tel", "email"]);
const NUMBER_LIKE = /^(?!0\d{5,}$)-?\d+(\.\d+)?$/; // เลขนำหน้า 0 ยาว ≥ 6 หลัก = เบอร์โทร ไม่ใช่ตัวเลข

function kindOf(key) {
  const k = key.toLowerCase();
  if (SAFE_KEYS.has(k)) return "safe";
  if (k === "id" || k === "entity_id" || k.endsWith("_id") || k.endsWith("_ids")) return "id";
  if (k.split("_").some((seg) => URL_SEGMENTS.has(seg))) return "url";
  if (k.split("_").some((seg) => PII_SEGMENTS.has(seg))) return "name";
  if (NAME_KEYS.has(k) || k.endsWith("_name") || k.endsWith("_names")) return "name";
  return "other";
}

export function createRedactor() {
  const ids = new Map();
  const idCounters = new Map();
  const names = new Map(); // `${key}\u0000${value}` → replacement
  const nameCounters = new Map();
  const urls = new Map();
  const fallbackKeys = new Set();
  const unknownPrefix = new Map(); // key → จำนวนค่า (ไม่เก็บ prefix เดิม)

  const replaceId = (key, raw) => {
    const value = String(raw);
    if (ids.has(value)) return ids.get(value);
    const cut = value.indexOf("_");
    const head = cut > 0 ? value.slice(0, cut) : "";
    const known = ID_PREFIXES.has(head);
    if (cut > 0 && !known) unknownPrefix.set(key, (unknownPrefix.get(key) ?? 0) + 1);
    const prefix = known ? head : "id";
    const n = (idCounters.get(prefix) ?? 0) + 1;
    idCounters.set(prefix, n);
    const out = `${prefix}_${n}`;
    ids.set(value, out);
    return out;
  };
  const replaceName = (key, value) => {
    const id = `${key}\u0000${value}`;
    if (names.has(id)) return names.get(id);
    const n = (nameCounters.get(key) ?? 0) + 1;
    nameCounters.set(key, n);
    const out = `${key} ${n}`;
    names.set(id, out);
    return out;
  };
  const replaceUrl = (value) => {
    if (!urls.has(value)) urls.set(value, `https://example.test/${urls.size + 1}`);
    return urls.get(value);
  };

  // value ใต้ key (อาเรย์ใช้ key เดียวกันกับสมาชิก)
  function field(key, value) {
    if (Array.isArray(value)) return value.map((v) => field(key, v));
    if (value !== null && typeof value === "object") return walk(value);
    const kind = kindOf(key);
    if (kind === "id") return typeof value === "string" || typeof value === "number" ? replaceId(key, value) : value;
    if (kind === "name" && typeof value === "number") return replaceName(key, String(value));
    if (typeof value !== "string") return value;
    if (kind === "safe") return value;
    if (kind === "url") return replaceUrl(value);
    if (kind === "name") return replaceName(key, value);
    if (DATE_LIKE.test(value) || NUMBER_LIKE.test(value)) return value;
    fallbackKeys.add(key);
    return replaceName(key, value);
  }

  function walk(value) {
    if (Array.isArray(value)) return value.map(walk);
    if (value === null || typeof value !== "object") return value;
    const out = {};
    for (const [key, v] of Object.entries(value)) out[key] = field(key, v);
    return out;
  }

  const redact = (value) => walk(value);
  redact.fallbackKeys = () => [...fallbackKeys];
  redact.unknownIdPrefixKeys = () => [...unknownPrefix].map(([key, count]) => `${key}×${count}`);
  return redact;
}
