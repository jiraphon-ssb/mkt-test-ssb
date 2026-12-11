/* เก็บ snapshot งบแคมเปญ Meta ลง ad_campaign_budgets (สเปก 2026-12-11 ads-optimize ข้อ 6)
   เรียกจาก ads-sync หลังเขียนค่าแอดสำเร็จ · ห้ามโยน — งบดึงไม่ได้ ค่าแอดต้องยังสำเร็จ
   เขียนแถวใหม่เมื่อ budgetChanged · ความถี่ 7 วันขยับ ≥ 0.05 (ความถี่ต้องสดพอให้เตือนชิ้นงานล้า)
   หรือแถวล่าสุดเป็นของวันก่อน (เวลาไทย) — วันละแถวแม้เท่าเดิม: observed_at ล่าสุดของบัญชี = วันที่ดึงสำเร็จจริง
   (รีวิวท้ายงาน 11 ธ.ค.: เขียนเฉพาะตอนเปลี่ยน → แคมเปญนิ่งหลุดจากช่วงที่หน้าเว็บโหลด และบอกไม่ได้ว่าวันนี้ดึงพังไหม) */
import { budgetChanged, buildAdsetLearningUrl, buildCampaignBudgetUrl, normalizeCampaignBudgets } from "./metaBudgets.js";
import { fetchAllPages } from "./metaInsights.js";
import { publicSyncCode } from "./adsSyncJob.js";

const TABLE = "ad_campaign_budgets";
const FREQUENCY_STEP = 0.05;
const LOOKBACK_DAYS = 30;   // แคมเปญที่ไม่มีแถวใน 30 วัน = ถือเป็นแคมเปญใหม่ (เขียนแถวใหม่ ไม่เสียหาย)

const frequencyMoved = (prev, next) => {
  if (prev?.frequency_7d == null || next.frequency_7d == null) return (prev?.frequency_7d ?? null) !== (next.frequency_7d ?? null);
  return Math.abs(Number(prev.frequency_7d) - next.frequency_7d) >= FREQUENCY_STEP - 1e-9;
};
/* numeric จาก PostgREST มาเป็นตัวเลขหรือสตริง — ทำให้เป็นตัวเลขก่อนเทียบกับค่าที่เพิ่ง normalize */
const bangkokDay = (iso) => new Date(Date.parse(iso) + 7 * 3_600_000).toISOString().slice(0, 10);
const olderDay = (prev, next) => prev?.observed_at != null && bangkokDay(prev.observed_at) < bangkokDay(next.observed_at);
const asNumber = (v) => (v == null ? null : Number(v));
const fromDb = (row) => ({ ...row, daily_budget: asNumber(row.daily_budget), lifetime_budget: asNumber(row.lifetime_budget) });

/** งบเป็นสถานะ "ตอนนี้" — ดึงเฉพาะ Meta และรอบที่ช่วงวันถึงวันนี้ (หน้า Sync สั่งย้อนหลังเป็นก้อนละ ≤14 วัน ไม่ต้องยิงทุกก้อน) */
export const shouldSyncBudgets = ({ provider, rangeTo, today }) => provider === "meta" && rangeTo === today;

export async function syncCampaignBudgets({ db, connection, token, version, fetch, sleep, now = new Date() }) {
  try {
    const opts = { fetch, token, sleep };
    const account = { version, accountId: connection.external_account_id };
    const { rows: campaigns } = await fetchAllPages(buildCampaignBudgetUrl(account), opts);
    const { rows: adsets } = await fetchAllPages(buildAdsetLearningUrl(account), opts);
    const observedAt = now.toISOString();
    const next = normalizeCampaignBudgets({ campaigns, adsets, currencyOffset: connection.config?.currencyOffset ?? 100, observedAt });

    const since = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000).toISOString();
    const { data: existing, error: readError } = await db.from(TABLE)
      .select("campaign_id,status,effective_status,budget_level,daily_budget,lifetime_budget,stop_time,learning,frequency_7d,observed_at")
      .eq("connection_id", connection.id).gte("observed_at", since).order("observed_at", { ascending: false });
    if (readError) throw new Error("BUDGET_SYNC_FAILED");
    const latest = new Map();
    for (const row of existing ?? []) {
      const prev = latest.get(row.campaign_id);
      if (!prev || row.observed_at > prev.observed_at) latest.set(row.campaign_id, fromDb(row));
    }

    const toWrite = next.filter((row) => {
      const prev = latest.get(row.campaign_id) ?? null;
      return budgetChanged(prev, row) || frequencyMoved(prev, row) || olderDay(prev, row);
    }).map((row) => ({ ...row, connection_id: connection.id }));
    if (toWrite.length) {
      const { error: insertError } = await db.from(TABLE).insert(toWrite);
      if (insertError) throw new Error("BUDGET_SYNC_FAILED");
    }
    return { written: toWrite.length, unchanged: next.length - toWrite.length, error: null };
  } catch (error) {
    return { written: 0, unchanged: 0, error: publicSyncCode(error, "BUDGET_SYNC_FAILED") };
  }
}
