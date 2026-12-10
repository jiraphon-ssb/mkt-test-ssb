-- 0019 — เป้าจากระบบขาย (ad_sales_goals) ไม่หายเมื่อมีคนกดบันทึกหน้าตั้งค่า
--
-- อาการ (10 ธ.ค. 69): กดบันทึกหน้าตั้งค่าค่าแอดแล้ว หน้าภาพรวม/Sync ขึ้น "ยังไม่ตั้งเป้าเดือนนี้" ทุกแบรนด์
-- สาเหตุ: mkt_save_state ลบ mkt_brand ทั้งตารางแล้วใส่คืน (remote_baseline: `delete from mkt_brand where true`)
--         FK ของ ad_sales_goals เป็น on delete cascade → เป้าทุกแถวถูกลบตาม จนกว่ารอบดึงยอดขายถัดไป
--         หลักฐาน: pg_stat ad_sales_goals ins/del/live = 30/30/0 · mkt_brand ins/del = 148/149
-- แก้: ใช้รูปเดียวกับตารางอื่นที่ผูกแบรนด์ (ad_connections · ad_rules · ad_targets · business_daily_facts
--      · ad_sales_goal_overrides) = no action deferrable initially deferred
--      ตรวจตอน commit — mkt_save_state ใส่แบรนด์คืนในทรานแซกชันเดียวกัน จึงผ่าน
--      ลบแบรนด์ที่ยังมีเป้าจริงๆ = บันทึกไม่ผ่าน (เหมือนตารางอื่น) ไม่ใช่เป้าหายเงียบ
-- ไม่แตะข้อมูล · ไม่มีตาราง/คอลัมน์ใหม่
--
-- rollback: src/supabase/migrations/rollback/0019_down.sql

begin;

alter table public.ad_sales_goals drop constraint if exists ad_sales_goals_brand_id_fkey;
alter table public.ad_sales_goals add constraint ad_sales_goals_brand_id_fkey
  foreign key (brand_id) references public.mkt_brand(id)
  on delete no action deferrable initially deferred;

commit;
