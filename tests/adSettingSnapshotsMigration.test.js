/* migration 0021 — ad_setting_snapshots (ประวัติการตั้งค่าแคมเปญ/ชุด/แอด)
   อ่านไฟล์เป็นข้อความ (แบบเดียวกับ adCampaignBudgetsMigration.test.js) — ไม่แตะฐานข้อมูล */
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const path = (rel) => new URL(rel, import.meta.url);
const read = (rel) => readFileSync(path(rel), "utf8");
const timestamped = read("../supabase/migrations/20261211120000_ad_setting_snapshots.sql");
const NUMBERED = "../src/supabase/migrations/0021_ad_setting_snapshots.sql";
const DOWN = "../src/supabase/migrations/rollback/0021_down.sql";

describe("migration 0021 — ad_setting_snapshots", () => {
  it("มีสำเนาแบบเลขลำดับ เหมือนกันทุกไบต์", () => {
    expect(existsSync(path(NUMBERED))).toBe(true);
    expect(read(NUMBERED)).toBe(timestamped);
  });

  it("บอกที่อยู่ไฟล์ rollback ในหัว migration", () =>
    expect(timestamped).toContain("rollback: src/supabase/migrations/rollback/0021_down.sql"));

  it("rollback ลบฟังก์ชันก่อนตาราง · ใช้ if exists · อยู่ในทรานแซกชันเดียว", () => {
    expect(existsSync(path(DOWN))).toBe(true);
    const down = read(DOWN);
    const fn = down.indexOf("drop function if exists public.record_ad_settings(uuid, timestamptz, jsonb);");
    const table = down.indexOf("drop table if exists public.ad_setting_snapshots;");
    expect(fn).toBeGreaterThan(-1);
    expect(table).toBeGreaterThan(fn);
    expect(down).toMatch(/\nbegin;\n/);
    expect(down.trim().endsWith("commit;")).toBe(true);
    expect(down).not.toMatch(/ad_connections|ad_daily_facts|ad_campaign_budgets/);   // ไม่แตะตารางอื่น
  });
});
