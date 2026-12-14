/* วางแผนสร้าง/ปิด ad_connections จาก mapping ในหน้าตั้งค่า (Edge Function ads-connections)
   ยอมเฉพาะบัญชีที่ผู้บันทึกเชื่อม OAuth ไว้เอง — กันผูก token ของบัญชีที่ไม่มีสิทธิ์ · เทสใน tests/adsConnections.test.js */
import { DEFAULT_LEAD_EVENT } from "./metaInsights.js";
import { OPENAI_LEAD_EVENTS, DEFAULT_OPENAI_LEAD_EVENT, OPENAI_ATTRIBUTION } from "./openaiAdsReports.js";

// ต้องตรงกับ ADS_PROVIDERS[meta].leadEvents ใน src/modules/marketing/ads/adsConnectorContract.js (มีเทสตรวจ)
export const META_LEAD_EVENTS = ["messaging_conversation_started_7d", "lead", "onsite_conversion.lead_grouped"];
export const META_ATTRIBUTIONS = ["platform_default", "7d_click_1d_view", "1d_click"];

function syncConfig(source = {}) {
  const days = Math.floor(Number(source.backfillDays));
  return {
    leadEvent: META_LEAD_EVENTS.includes(source.leadEvent) ? source.leadEvent : DEFAULT_LEAD_EVENT,
    attribution: META_ATTRIBUTIONS.includes(source.attribution) ? source.attribution : "platform_default",
    backfillDays: days >= 1 && days <= 180 ? days : 30,
  };
}

/* รูปแบบรหัสบัญชีต่อช่องทาง — Meta ขึ้นต้น act_ · Google เป็นตัวเลขล้วน (customerIdOf ล้างขีดให้แล้ว)
   ตรวจที่นี่ก่อนเขียน เพราะพิมพ์ผิดหนึ่งตัวแล้วไปเจอตอนดึงข้อมูลล้มจะหาสาเหตุยาก */
const ACCOUNT_ID_SHAPE = { meta: /^act_\d+$/, google: /^\d{6,}$/, openai: /^[A-Za-z0-9_-]{6,}$/ };

function openaiSyncConfig(source = {}) {
  const days = Math.floor(Number(source.backfillDays));
  return {
    leadEvent: OPENAI_LEAD_EVENTS.includes(source.leadEvent) ? source.leadEvent : DEFAULT_OPENAI_LEAD_EVENT,
    attribution: OPENAI_ATTRIBUTION,
    backfillDays: days >= 1 && days <= 180 ? days : 30,
  };
}

// จำนวนวัน YYYY-MM-DD ถึง YYYY-MM-DD นับรวมสองปลาย (คำนวณแบบ UTC ไม่เลื่อน timezone) · ไม่ใช่วันที่ที่ถูกต้อง = null
function inclusiveDays(since, today) {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(since ?? "") || !re.test(today ?? "")) return null;
  const diff = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86400000;
  return Number.isFinite(diff) && diff >= 0 ? diff + 1 : null;
}

/** @param {{ provider?: string, mappings?: any, source?: any, authorizedAccounts?: any[], existing?: any[], replace?: any, fileSince?: any, today?: string | null }} args */
export function planConnections({ provider = "meta", mappings = {}, source = {}, authorizedAccounts = [], existing = [], replace = {}, fileSince = {}, today = null }) {
  const accounts = new Map(authorizedAccounts.map((account) => [String(account.external_account_id), account]));
  const config = provider === "openai" ? openaiSyncConfig(source) : syncConfig(source);
  const enabled = Object.entries(mappings)
    .filter(([, row]) => row?.enabled && String(row.accountId ?? "").trim())
    .map(([brandId, row]) => ({ brandId, accountId: String(row.accountId).trim() }));
  const counts = enabled.reduce((map, row) => map.set(row.accountId, (map.get(row.accountId) ?? 0) + 1), new Map());

  const upserts = [], promotions = [], errors = [];
  for (const { brandId, accountId } of enabled) {
    const fail = (code, extra = {}) => errors.push({ brandId, accountId, code, ...extra });
    if (!(ACCOUNT_ID_SHAPE[provider] ?? ACCOUNT_ID_SHAPE.meta).test(accountId)) { fail("ACCOUNT_ID_INVALID"); continue; }
    if (counts.get(accountId) > 1) { fail("ACCOUNT_MAPPED_TWICE"); continue; }
    const account = accounts.get(accountId);
    if (!account) { fail("ACCOUNT_NOT_AUTHORIZED"); continue; }
    if (account.account_status != null && Number(account.account_status) !== 1) { fail("ACCOUNT_NOT_ACTIVE"); continue; }
    // บัญชีผู้จัดการของ Google (MCC) ไม่มีค่าแอดของตัวเอง ยิงรายงานไม่ได้ — กันตั้งแต่ตอนผูก
    if (account.is_manager) { fail("GOOGLE_MANAGER_ACCOUNT"); continue; }
    let rowConfig = account.login_customer_id ? { ...config, loginCustomerId: account.login_customer_id } : config;
    let target = upserts, promotedId = null;
    if (provider === "openai" || provider === "google") {
      const same = existing.find((c) => c.provider === provider && c.external_account_id === accountId);
      if (same?.config?.source === "file") {
        // แถวไฟล์ (แม้ disabled) อยู่แบรนด์อื่น = หยุดเสมอ ไม่ย้ายแบรนด์ให้อัตโนมัติ
        if (same.brand_id !== brandId) { fail("ACCOUNT_ON_OTHER_BRAND"); continue; }
        promotedId = same.id;
      } else if (!same || same.brand_id !== brandId) {
        // ไม่มีแถวรหัสนี้ หรือเป็นแถว API ของแบรนด์อื่น (กำลังย้ายมา) — แบรนด์นี้ต้องไม่เหลือแถวไฟล์ค้างคู่กับแถว API (ยอดนับซ้ำ)
        const candidates = existing
          .filter((c) => c.provider === provider && c.brand_id === brandId && c.config?.source === "file" && c.status !== "disabled")
          .map((c) => c.id);
        if (candidates.length) {
          const targetId = replace?.[brandId];
          if (!targetId) { fail("FILE_CONNECTION_EXISTS", { candidates }); continue; }
          if (!candidates.includes(targetId)) { fail("REPLACE_TARGET_INVALID"); continue; }
          // เลื่อนขั้นแถวไฟล์ไปใช้รหัสที่แถว API ของแบรนด์อื่นถือไว้ = ชน unique (provider+account) ฐานข้อมูลจะปฏิเสธ — ให้ปลดแมปที่แบรนด์นั้นก่อน
          if (same) { fail("ACCOUNT_ON_OTHER_BRAND"); continue; }
          promotedId = targetId; target = promotions;
        }
      }
      const span = promotedId ? inclusiveDays(fileSince?.[promotedId], today) : null;
      if (span != null) rowConfig = { ...rowConfig, backfillDays: Math.min(180, Math.max(rowConfig.backfillDays, span)) };
    }
    target.push({
      ...(target === promotions ? { id: promotedId } : {}),
      provider, brand_id: brandId, external_account_id: accountId,
      account_name: account.account_name ?? "",
      currency: /^[A-Z]{3}$/.test(account.currency ?? "") ? account.currency : "THB",
      timezone: account.timezone || "Asia/Bangkok",
      status: "connected", authorization_id: account.authorization_id,
      // login_customer_id ติดไปกับ config เพื่อให้ ads-sync รู้ว่าต้องเรียกผ่านบัญชีผู้จัดการตัวไหน
      config: rowConfig,
    });
  }

  // ปิดเฉพาะ connection ที่บัญชีไม่มี mapping เปิดใช้แล้ว · ตัวที่ยัง map อยู่แต่ผู้บันทึกไม่มีสิทธิ์ ปล่อยไว้
  const stillMapped = new Set(enabled.map((row) => row.accountId));   // ยึดบัญชี: upsert ย้ายแบรนด์ใช้แถวเดิม (unique provider+account)
  const disable = existing
    // บัญชีที่ป้อนข้อมูลด้วยไฟล์ไม่ได้มาจาก mapping — ห้ามปิดตามเพราะไม่มีใน mapping
    .filter((c) => c.provider === provider && c.config?.source !== "file" && c.status !== "disabled" && !stillMapped.has(c.external_account_id))
    .map((c) => c.id);
  return { upserts, promotions, disable, errors };
}

/** บัญชีโฆษณาจาก OAuth ของทุกคนในทีมที่ยังใช้ได้ · บัญชีเดียวกันหลายคนเชื่อม: ใช้ token ของผู้เรียกก่อน ไม่งั้นตัวที่ยืนยันล่าสุด */
/** @param {any[]} [accounts] @param {any[]} [authorizations] @param {{ callerUserId?: string | null, now?: number, activeUserIds?: Set<string> | null }} [options] */
export function liveTeamAccounts(accounts = [], authorizations = [], { callerUserId = null, now = Date.now(), activeUserIds = null } = {}) {
  const live = new Map(authorizations
    // activeUserIds: ผู้ใช้ที่ยังมีโปรไฟล์ทีม active — คนที่ออก/ถูกปิดโปรไฟล์ token ไม่ถูกใช้ผูกหรือดึงข้อมูล
    .filter((a) => a.status === "connected" && (!a.expires_at || Date.parse(a.expires_at) > now) && (!activeUserIds || activeUserIds.has(a.user_id)))
    .map((a) => [a.id, a]));
  const rank = (account) => {
    const auth = live.get(account.authorization_id);
    return [auth.user_id === callerUserId ? 1 : 0, Date.parse(auth.last_verified_at ?? "") || 0];
  };
  const best = new Map();
  for (const account of accounts) {
    if (!live.has(account.authorization_id)) continue;
    const current = best.get(account.external_account_id);
    if (!current) { best.set(account.external_account_id, account); continue; }
    const [a1, a2] = rank(account), [c1, c2] = rank(current);
    if (a1 > c1 || (a1 === c1 && a2 > c2)) best.set(account.external_account_id, account);
  }
  return [...best.values()];
}
