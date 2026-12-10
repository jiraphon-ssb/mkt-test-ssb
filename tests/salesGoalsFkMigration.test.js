/* migration 0019 — เป้าจากระบบขาย (ad_sales_goals) ต้องไม่หายเมื่อมีคนกดบันทึกหน้าตั้งค่า
   สาเหตุ (10 ธ.ค. 69): mkt_save_state ลบ mkt_brand ทั้งตารางแล้วใส่คืน + FK ของ ad_sales_goals เป็น on delete cascade
   → เป้าทุกแบรนด์ถูกลบตามจนกว่ารอบดึงยอดขายถัดไป · ตารางอื่นที่ผูกแบรนด์ใช้ no action deferrable initially deferred อยู่แล้ว
   อ่านไฟล์เป็นข้อความ (แบบเดียวกับ openaiAdsMigration.test.js) — ไม่แตะฐานข้อมูล */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const timestamped = read("../supabase/migrations/20261210120000_sales_goals_keep_on_brand_save.sql");
const numbered = read("../src/supabase/migrations/0019_sales_goals_keep_on_brand_save.sql");
const down = read("../src/supabase/migrations/rollback/0019_down.sql");
const strip = (sql) => sql.replace(/--.*$/gm, "");

describe("migration 0019 — เป้าไม่หายตอนบันทึกบอร์ด", () => {
  it("สองสำเนาเหมือนกันทุกไบต์", () => expect(numbered).toBe(timestamped));

  it("FK ของ ad_sales_goals เปลี่ยนเป็น no action deferrable initially deferred (รูปเดียวกับ ad_sales_goal_overrides)", () => {
    const sql = strip(timestamped);
    expect(sql).toMatch(/alter table public\.ad_sales_goals drop constraint if exists ad_sales_goals_brand_id_fkey;/);
    expect(sql).toMatch(/alter table public\.ad_sales_goals add constraint ad_sales_goals_brand_id_fkey\s+foreign key \(brand_id\) references public\.mkt_brand\(id\)\s+on delete no action deferrable initially deferred;/);
    expect(sql).not.toMatch(/on delete cascade/i);
  });

  it("ทำในทรานแซกชันเดียว — ไม่มีช่วงที่ตารางไม่มี FK ค้างอยู่", () => {
    const sql = strip(timestamped);
    expect(sql.trim().startsWith("begin;")).toBe(true);
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });

  it("ไม่ลบ/แก้ข้อมูล — แตะแค่ constraint", () => {
    expect(strip(timestamped)).not.toMatch(/\b(delete from|truncate|update public\.|insert into)\b/i);
  });

  it("rollback คืน FK แบบเดิม (cascade)", () => {
    const sql = strip(down);
    expect(sql).toMatch(/drop constraint if exists ad_sales_goals_brand_id_fkey;/);
    expect(sql).toMatch(/foreign key \(brand_id\) references public\.mkt_brand\(id\)\s+on delete cascade;/);
  });
});
