-- 0020 — ad_campaign_budgets: ประวัติงบแคมเปญจาก Meta สำหรับหน้า Optimize แอด
--
-- สเปก: docs/superpowers/specs/2026-12-11-ads-optimize-design.md ข้อ 6 (อาร์ตอนุมัติ 11 ธ.ค. 69)
-- ใครเขียน: ads-sync (service role) หลังเขียนค่าแอดสำเร็จ · เขียนแถวใหม่เฉพาะเมื่องบ/สถานะ/การเรียนรู้เปลี่ยน
--           หรือความถี่ 7 วันขยับ ≥ 0.05 — ประวัติที่ได้ใช้จับ "ทีมปรับงบเมื่อไหร่" และวัดผลก่อน/หลัง
-- ใครอ่าน: ผู้ใช้ที่ล็อกอิน (เหมือน ad_daily_facts) · เว็บอ่านอย่างเดียว ไม่มีอะไรเขียนกลับ Meta
-- เงินเป็นหน่วยบาท (ads-sync แปลงจากหน่วยย่อยของ Meta แล้ว) · budget_level = adset → งบตั้งที่ชุดโฆษณา ยังไม่รองรับ
-- ไม่แตะข้อมูลเดิม · rollback: src/supabase/migrations/rollback/0020_down.sql

begin;

create table public.ad_campaign_budgets (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.ad_connections(id) on delete cascade,
  campaign_id text not null,
  campaign_name text,
  status text,
  effective_status text,
  budget_level text not null check (budget_level in ('campaign','adset')),
  daily_budget numeric(14,2) check (daily_budget is null or daily_budget >= 0),
  lifetime_budget numeric(14,2) check (lifetime_budget is null or lifetime_budget >= 0),
  budget_remaining numeric(14,2) check (budget_remaining is null or budget_remaining >= 0),
  start_time timestamptz,
  stop_time timestamptz,
  reach_7d bigint check (reach_7d is null or reach_7d >= 0),
  frequency_7d numeric(8,4) check (frequency_7d is null or frequency_7d >= 0),
  learning boolean not null default false,
  observed_at timestamptz not null default now(),
  unique (connection_id, campaign_id, observed_at)
);

-- unique ข้างบนขึ้นต้นด้วย connection_id = index ของ FK ไปในตัว และใช้หาแถวล่าสุดต่อแคมเปญ (สแกนถอยหลัง)
-- หน้าเว็บอ่านช่วง observed_at >= วันที่ — index แยก
create index ad_campaign_budgets_observed_idx on public.ad_campaign_budgets(observed_at);

alter table public.ad_campaign_budgets enable row level security;
create policy ad_campaign_budgets_read on public.ad_campaign_budgets for select to authenticated using (true);

-- Supabase ให้สิทธิ์ตารางใหม่กับ anon/authenticated อัตโนมัติ — ถอนสิทธิ์เขียน (เขียนได้เฉพาะ service role)
revoke insert, update, delete, truncate on public.ad_campaign_budgets from anon, authenticated;

commit;
