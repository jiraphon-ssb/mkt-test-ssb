-- rollback 0020 — ลบตาราง ad_campaign_budgets (ประวัติงบแคมเปญจาก Meta)
-- ⚠️ ถอยแล้วประวัติงบหายทั้งหมด (ดึงใหม่ได้แค่งบปัจจุบัน ประวัติการปรับงบย้อนหลังกลับมาไม่ได้)
-- ต้อง deploy ads-sync เวอร์ชันก่อนหน้าก่อน ไม่งั้นรอบ sync จะเขียนงบไม่สำเร็จ (ค่าแอดยังเข้าตามปกติ)

begin;

drop table if exists public.ad_campaign_budgets;

commit;
