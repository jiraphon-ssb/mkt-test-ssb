-- rollback 0019 — คืน FK ของ ad_sales_goals เป็นแบบเดิม (on delete cascade · ตาม 20260916160000_ad_sales_goals.sql)
-- ⚠️ หลังถอย: กดบันทึกหน้าตั้งค่าแล้วเป้าจะถูกลบตามแบรนด์อีก จนกว่ารอบดึงยอดขายถัดไป

begin;

alter table public.ad_sales_goals drop constraint if exists ad_sales_goals_brand_id_fkey;
alter table public.ad_sales_goals add constraint ad_sales_goals_brand_id_fkey
  foreign key (brand_id) references public.mkt_brand(id)
  on delete cascade;

commit;
