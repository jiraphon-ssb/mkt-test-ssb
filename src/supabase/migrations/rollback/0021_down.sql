-- rollback 0021 — ลบตาราง ad_setting_snapshots + ฟังก์ชัน record_ad_settings (ประวัติการตั้งค่าแคมเปญ/ชุด/แอด)
-- ⚠️ ถอยแล้วประวัติการตั้งค่าหายทั้งหมด ดึงใหม่ได้แค่ค่าวันที่ sync · การเปลี่ยนแปลงย้อนหลังกลับมาไม่ได้
-- ads-sync เวอร์ชันใหม่ยังทำงานต่อได้: เขียนการตั้งค่าไม่สำเร็จจะคืน SETTINGS_WRITE_FAILED แต่ค่าแอดยังเข้าตามปกติ
--   ถ้าไม่อยากเห็น error ใน log ให้ deploy ads-sync เวอร์ชันก่อนหน้าก่อน
-- หน้าแคมเปญยังเปิดได้ (อ่านตารางไม่สำเร็จ = ไม่แสดงประวัติการตั้งค่า)

begin;

drop function if exists public.record_ad_settings(uuid, timestamptz, jsonb);
drop table if exists public.ad_setting_snapshots;   -- index + policy หายไปกับตาราง

commit;
