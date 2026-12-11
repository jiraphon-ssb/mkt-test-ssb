/* งบแคมเปญจาก Meta (สเปก 2026-12-11 ads-optimize ข้อ 6) — pure ใช้ทั้ง ads-sync (Deno) และเว็บ
   อ่านอย่างเดียว: คำขอ GET 2 ตัวต่อบัญชี (แคมเปญ+ความถี่ 7 วัน · ชุดโฆษณาที่กำลังเรียนรู้) ไม่มีอะไรเขียนกลับ Meta */
import { syncError } from "./metaInsights.js";

const GRAPH = "https://graph.facebook.com";
export const META_BUDGET_FIELDS_VERSION = 1;
const CAMPAIGN_FIELDS = "id,name,status,effective_status,daily_budget,lifetime_budget,budget_remaining,start_time,stop_time,insights.date_preset(last_7d){reach,frequency}";
const ADSET_FIELDS = "campaign_id,effective_status,learning_stage_info";

function accountPath(version, accountId) {
  if (!/^v\d+\.\d+$/.test(String(version ?? ""))) throw syncError("GRAPH_VERSION_INVALID");
  const id = String(accountId ?? "").replace(/^act_/, "");
  if (!/^\d+$/.test(id)) throw syncError("ACCOUNT_ID_INVALID");
  return `${GRAPH}/${version}/act_${id}`;
}
function listUrl(base, edge, fields, statuses) {
  const url = new URL(`${base}/${edge}`);
  url.searchParams.set("fields", fields);
  url.searchParams.set("effective_status", JSON.stringify(statuses));
  url.searchParams.set("limit", "200");
  return url.toString();
}

/** แคมเปญที่เปิด/หยุดชั่วคราว พร้อมงบ + reach/ความถี่ 7 วันล่าสุด */
export const buildCampaignBudgetUrl = ({ version, accountId }) => listUrl(accountPath(version, accountId), "campaigns", CAMPAIGN_FIELDS, ["ACTIVE", "PAUSED"]);
/** ชุดโฆษณาที่เปิดอยู่ พร้อมสถานะการเรียนรู้ */
export const buildAdsetLearningUrl = ({ version, accountId }) => listUrl(accountPath(version, accountId), "adsets", ADSET_FIELDS, ["ACTIVE"]);

/** ตัวเลขบวกหรือศูนย์ · อย่างอื่น = null (ไม่ปล่อย NaN ลงฐานข้อมูล) */
const nonNeg = (v) => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};
/** หน่วยย่อยของ Meta → หน่วยเงิน · ปัด 2 ตำแหน่งกันเศษ float */
const money = (v, offset) => {
  const n = nonNeg(v);
  return n == null ? null : Math.round((n / offset) * 100) / 100;
};

/**
 * แถวคำตอบ Meta → BudgetRow ต่อแคมเปญ
 * budget_level = "adset" เมื่อแคมเปญไม่มีงบทั้งรายวันและตลอดแคมเปญ (งบตั้งที่ชุดโฆษณา — ยังไม่รองรับ ไม่เดาตัวเลข)
 * learning = มีชุดโฆษณาที่เปิดอยู่ในแคมเปญนี้ status LEARNING (FAIL = learning limited ไม่นับ)
 */
export function normalizeCampaignBudgets({ campaigns = [], adsets = [], currencyOffset = 100, observedAt }) {
  const offset = Number(currencyOffset) > 0 ? Number(currencyOffset) : 100;
  const learning = new Set(adsets
    .filter((a) => a?.effective_status === "ACTIVE" && a?.learning_stage_info?.status === "LEARNING")
    .map((a) => String(a.campaign_id)));
  return campaigns.filter((c) => c?.id != null && c.id !== "").map((c) => {
    const daily = money(c.daily_budget, offset);
    const lifetime = money(c.lifetime_budget, offset);
    const insight = c.insights?.data?.[0] ?? null;
    return {
      campaign_id: String(c.id),
      campaign_name: c.name ?? null,
      status: c.status ?? null,
      effective_status: c.effective_status ?? null,
      budget_level: daily == null && lifetime == null ? "adset" : "campaign",
      daily_budget: daily,
      lifetime_budget: lifetime,
      budget_remaining: money(c.budget_remaining, offset),
      start_time: c.start_time ?? null,
      stop_time: c.stop_time ?? null,
      reach_7d: insight ? nonNeg(insight.reach) : null,
      frequency_7d: insight ? nonNeg(insight.frequency) : null,
      learning: learning.has(String(c.id)),
      observed_at: observedAt,
    };
  });
}

/* เทียบเฉพาะสิ่งที่ "คนปรับ" — reach/ความถี่/งบคงเหลือเปลี่ยนทุกวัน ไม่นับว่าปรับงบ */
const CHANGE_KEYS = ["status", "effective_status", "budget_level", "daily_budget", "lifetime_budget", "stop_time", "learning"];
export const budgetChanged = (prev, next) => !prev || CHANGE_KEYS.some((k) => (prev[k] ?? null) !== (next[k] ?? null));
