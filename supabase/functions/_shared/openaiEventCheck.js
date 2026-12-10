/* ตรวจ event ที่เลือกกับ OpenAI ก่อนเขียน connection (ads-connections · เฉพาะ openai) — เทส tests/openaiEventCheck.test.js
   inject decrypt/fetch เพื่อเทสได้ · ไม่แตะ DB · key อยู่ในตัวแปรชั่วคราวต่อ authorization แล้วทิ้ง */
import { eventsRequest } from "./openaiAdsReports.js";
import { todayInTimeZone } from "./metaInsights.js";

// วันก่อนหน้าของ YYYY-MM-DD (UTC ล้วน ไม่เลื่อน timezone)
const dayBefore = (day) => new Date(Date.parse(`${day}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

/**
 * @param {{ plan: any, existing?: any[], liveAuthIds: Set<string>, now?: Date,
 *   decryptFor: (authorizationId: string) => Promise<string>,
 *   fetchEvents: (request: any, apiKey: string) => Promise<any> }} args
 * @returns {Promise<{ plan: any, abortCode: string | null, abortAt: { brandId: string, accountId: string } | null, abortAuthorizationId?: string | null }>}
 */
export async function checkOpenAiEvents({ plan, existing = [], liveAuthIds, now = new Date(), decryptFor, fetchEvents }) {
  const rows = [...(plan.promotions ?? []), ...(plan.upserts ?? [])];
  const dropped = new Set();
  const errors = [];
  const keys = new Map();
  for (const row of rows) {
    const at = { brandId: row.brand_id, accountId: row.external_account_id };
    const authId = row.authorization_id;
    if (!liveAuthIds.has(authId)) return { plan, abortCode: "AUTHORIZATION_NOT_READY", abortAt: at };   // fail closed
    if (!keys.has(authId)) keys.set(authId, await decryptFor(authId));
    const timezone = row.timezone || "Asia/Bangkok";
    const day = dayBefore(todayInTimeZone(now, timezone));
    try {
      await fetchEvents(eventsRequest({ since: day, until: day, timezone, eventName: row.config?.leadEvent, daily: false }), keys.get(authId));
    } catch (error) {
      const code = error?.code;
      if (code !== "OPENAI_EVENT_UNKNOWN") {
        // abortAuthorizationId ใช้ฝั่ง server (ตี key ตายว่า expired) — ไม่อยู่ใน abortAt ที่ส่งกลับหน้าเว็บ
        return { plan, abortCode: typeof code === "string" && /^OPENAI_[A-Z_]+$/.test(code) ? code : "CONNECTIONS_SAVE_FAILED", abortAt: at, abortAuthorizationId: authId };
      }
      dropped.add(`${row.brand_id}:${row.external_account_id}`);
      errors.push({ ...at, code: "OPENAI_EVENT_UNKNOWN" });
    }
  }
  if (!dropped.size) return { plan, abortCode: null, abortAt: null };
  const keep = (r) => !dropped.has(`${r.brand_id}:${r.external_account_id}`);
  // แบรนด์ที่แถวใหม่ถูกตัดเพราะ event ไม่รู้จัก ยังใช้การผูกเดิมต่อ (ไม่ปิด) จนกว่าการผูกใหม่จะใช้ได้
  // error อื่นของ planner (ACCOUNT_NOT_AUTHORIZED ฯลฯ) คงพฤติกรรมเดิม — ไม่แตะ disable
  const brands = new Set([...dropped].map((k) => k.split(":")[0]));
  const brandOf = new Map(existing.map((c) => [c.id, c.brand_id]));
  return {
    plan: {
      ...plan,
      promotions: (plan.promotions ?? []).filter(keep),
      upserts: (plan.upserts ?? []).filter(keep),
      disable: (plan.disable ?? []).filter((id) => !brands.has(brandOf.get(id))),
      errors: [...(plan.errors ?? []), ...errors],
    },
    abortCode: null, abortAt: null,
  };
}
