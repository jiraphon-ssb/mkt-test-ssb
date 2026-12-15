import { goalNumber } from "../../../../supabase/functions/_shared/goalNumbers.js";
export { goalNumber };

export function targetOf(goal, basis = "total") {
  if (!goal) return null;
  const total = goalNumber(goal.sales_target);
  const fresh = goalNumber(goal.sales_new_target);
  if (basis === "new") return fresh;
  if (basis !== "old") return total;

  // รักษาเป้าเก่าจากต้นทาง แม้ไม่มีเป้าใหม่ ช่อง null ที่ต้นทางส่งมาต้องคงเป็นช่องว่าง
  // คำนวณส่วนต่างเฉพาะแถวรุ่นเดิมที่ไม่มีคอลัมน์นี้ หรือเมื่อมีการแก้ฐานรวม/ใหม่เอง
  const manual = goal.sources?.sales_target === "manual" || goal.sources?.sales_new_target === "manual";
  if (manual && total != null && fresh != null) return goalNumber(Number((total - fresh).toFixed(4)));
  if ("sales_old_target" in goal || goal.goal_source === "tmk_month") return goalNumber(goal.sales_old_target);
  return total != null && fresh != null && total > fresh ? Number((total - fresh).toFixed(4)) : null;
}

export const SPLIT_STAGES = { qualified: "leads", deposits: "deposits", closed: "orders" };
export function stageTarget(goal, metric, basis = "total") {
  const suffix = basis === "new" || basis === "old" ? "_" + basis : "";
  return goalNumber(goal?.[metric + suffix + "_target"]);
}
