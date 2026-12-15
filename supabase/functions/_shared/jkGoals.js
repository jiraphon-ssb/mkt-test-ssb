/* เป้าเดือนของ JUNTAKARN (ระบบ TMK Operation) → ad_sales_goals ของ b_jt
   ข้อตกลง 10 พ.ย. 2569:
     · เป้ายอด = Facebook + LINE ตาม RPC เท่านั้น รวมถึงเป้าใหม่/เก่าเมื่อ TMK ส่งมา
     · งบแอด = Facebook + Instagram = ค่าแอด Meta (RPC คัดให้แล้ว) → ใส่ platform_budgets.meta ด้วย
     · ROAS คิดเองจากสองตัวนี้ ไม่ลอกของ TMK (ของเขาหารด้วยงบแอดรวมทุกแพลตฟอร์ม)
     · ระบบ TMK ไม่มีเป้าออเดอร์ · คนทัก · CPL · CAC → ปล่อยว่าง
   กติกาที่ห้ามพลาด: เดือนที่ทีมยังไม่ตั้งเป้า (has_row = false หรือไม่มีทั้งเป้าและงบ) = ไม่เขียนอะไร
   ไม่งั้นรอบดึงจะเขียนศูนย์ทับเป้าที่คนตั้งไว้เอง */
import { JK_BRAND_ID } from "./jkFacts.js";
import { goalNumber } from "./goalNumbers.js";

const MONTH_START = /^\d{4}-\d{2}-01$/;

/** คอลัมน์ที่ขอจาก RPC — ขอเท่านี้เสมอ (ข้อมูลลูกค้าไม่ข้ามระบบ ตัดตั้งแต่ฝั่งขอ ไม่ใช่ดึงมาแล้วทิ้ง) */
export const JK_BASE_GOAL_COLUMNS = ["month", "sales_target", "ad_budget", "sales_target_all", "ad_budget_all", "has_row"];
export const JK_GOAL_COLUMNS = [...JK_BASE_GOAL_COLUMNS, "sales_new_target", "sales_old_target"];

// PostgREST รุ่นเดิมไม่มีสองคอลัมน์นี้ ถ้าผิดสิทธิ์หรืออ่านคอลัมน์หลักไม่ได้ ห้ามกลบ error
export function jkNeedsLegacyGoals(status, error) {
  return status === 400 && ["42703", "PGRST204"].includes(error?.code)
    && /\bsales_(new|old)_target\b/.test(String(error?.message ?? ""));
}

/** ค่าที่ใช้ได้ต้องเป็นตัวเลขบวก — 0 / ติดลบ / พัง = "ไม่ได้ตั้ง" (null) ไม่ใช่ศูนย์จริง */
const positive = (value) => {
  const n = goalNumber(value);
  return n > 0 ? n : null;
};

const ROAS_MAX = 99_999_999;
const roasOf = (salesTarget, adBudget) => {
  if (salesTarget === null || adBudget === null) return null;
  const value = salesTarget / adBudget;
  return Number.isFinite(value) && value <= ROAS_MAX ? value : null;
};

export function jkGoalRows(rows = []) {
  const out = [];
  for (const row of rows ?? []) {
    const month = String(row?.month ?? "").slice(0, 10);
    if (!MONTH_START.test(month)) continue;
    if (row?.has_row === false) continue;
    // RPC เดิมใช้ 0 แทนยอดรวมที่ยังไม่ตั้ง ส่วนช่องแยกใช้ null และรับศูนย์จริง
    const fresh = goalNumber(row.sales_new_target), returning = goalNumber(row.sales_old_target);
    const sum = fresh != null && returning != null ? fresh + returning : null;
    const salesTarget = positive(row?.sales_target) ?? sum;
    if (salesTarget != null && (fresh > salesTarget || returning > salesTarget ||
        (sum != null && Math.abs(sum - salesTarget) > 0.00005))) {
      throw Object.assign(new Error("JK_GOAL_SPLIT_MISMATCH"), { code: "JK_GOAL_SPLIT_MISMATCH" });
    }
    const adBudget = positive(row?.ad_budget);
    if (salesTarget === null && adBudget === null && fresh === null && returning === null) continue;
    out.push({
      brand_id: JK_BRAND_ID,
      month,
      version: 0,                       // ระบบ TMK ไม่มีเวอร์ชันเป้าเหมือน sale_goal ของพี่ทัช
      goal_source: "tmk_month",
      sales_target: salesTarget,
      sales_new_target: fresh,
      sales_old_target: returning,
      ad_budget: adBudget,
      // numeric(12,4) รับได้ราว 1e8 — งบแอดที่พิมพ์ผิดเป็น 0.01 จะทำให้ ROAS ล้นและรอบล้มทั้งรอบ (22003)
      roas: roasOf(salesTarget, adBudget),
      platform_budgets: adBudget !== null ? { meta: adBudget } : {},
    });
  }
  return out;
}

/** คอลัมน์ที่ไม่ได้ขอแต่กลับมา — ใช้หยุดก่อนเขียนลงฐาน (ด่านที่สองของกติกาข้อมูลไม่ข้ามระบบ) */
export function jkGoalExtraColumns(rows = []) {
  const extra = new Set();
  for (const row of rows ?? []) {
    for (const column of Object.keys(row ?? {})) if (!JK_GOAL_COLUMNS.includes(column)) extra.add(column);
  }
  return [...extra].sort();
}
