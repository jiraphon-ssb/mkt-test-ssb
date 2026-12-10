/* migration 0018 — ChatGPT Ads API: authorization ของ openai · RPC แทนแถวไฟล์ · นำเข้าไฟล์เฉพาะบัญชีแบบไฟล์
   อ่านไฟล์เป็นข้อความ (แบบเดียวกับ adsLevelContract.test.js) — ไม่แตะฐานข้อมูล */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const timestamped = read("../supabase/migrations/20261210090000_openai_ads_api.sql");
const numbered = read("../src/supabase/migrations/0018_openai_ads_api.sql");
const down = read("../src/supabase/migrations/rollback/0018_down.sql");
const sql = timestamped;

describe("migration 0018 — openai ads api", () => {
  it("สองสำเนาเหมือนกันทุกไบต์", () => expect(numbered).toBe(timestamped));

  it("authorization รับ openai", () => expect(sql).toMatch(/ad_provider_authorizations_provider_check\s+check \(provider in \('meta','google','tiktok','shopee','openai'\)\)/));

  it("RPC เขียนยอด: ทิ้งตัวเก่า · flag ปิดเป็นค่าเริ่มต้น · ลบเฉพาะแถวไฟล์ของวันที่มีใน p_rows", () => {
    expect(sql).toContain("drop function if exists public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb)");
    expect(sql).toContain("p_supersede_file boolean default false");
    expect(sql).toMatch(/f\.level = 'account' and f\.import_batch_id is not null\s+and f\.fact_date in \(select distinct \(e->>'fact_date'\)::date from jsonb_array_elements\(p_rows\) e\)/);
    expect(sql).toContain("jsonb_build_object('superseded'");
    expect(sql).toMatch(/grant execute on function public\.ads_replace_daily_facts\(uuid, uuid, text, date, date, jsonb, jsonb, boolean\) to service_role/);
    expect(sql).not.toMatch(/grant execute on function public\.ads_replace_daily_facts[^;]*to (anon|authenticated)/);
  });

  it("ตัวนับที่ลบมีชนิดและค่าเริ่มต้น (flag ปิดแล้ว summary ยังทำงาน)", () => {
    expect(sql).toMatch(/v_gone_rows integer := 0;/);
    expect(sql).toMatch(/v_gone_spend numeric := 0;/);
  });

  it("นำเข้าไฟล์รับเฉพาะบัญชีแบบไฟล์", () => {
    expect(sql).toContain("c.config->>'source' = 'file'");
    expect(sql).toMatch(/c\.id = v_connection and c\.config->>'source' = 'file'/);
  });

  it("mkt_ads_import_facts คงลายเซ็น/โหมดเดิม", () => {
    expect(sql).toContain("create or replace function mkt_ads_import_facts(p_batch jsonb, p_rows jsonb)");
    expect(sql).toMatch(/language plpgsql security definer set search_path = '' as \$\$/);
  });

  it("supersede อยู่หลัง get diagnostics (row_count ไม่ถูกทับ)", () => {
    const diag = sql.indexOf("get diagnostics written = row_count");
    const sup = sql.indexOf("if p_supersede_file then");
    expect(diag).toBeGreaterThan(-1);
    expect(sup).toBeGreaterThan(diag);
  });

  it("supersede ใช้ได้เฉพาะ level ad", () => {
    expect(sql).toContain("if p_supersede_file and p_level <> 'ad' then");
    expect(sql).toContain("raise exception 'p_supersede_file ใช้ได้กับ level ad เท่านั้น' using errcode = '22023'");
    expect(sql.indexOf("p_supersede_file ใช้ได้กับ level ad เท่านั้น")).toBeLessThan(sql.indexOf("'LEVEL_INVALID'"));
  });

  it("นำเข้าไฟล์: แยกกรณีไม่พบบัญชีออกจากบัญชีแบบ API", () => {
    expect(sql).toContain("if v_connection is null or not exists (select 1 from public.ad_connections c where c.id = v_connection) then");
    expect(sql).toContain("raise exception 'ไม่พบบัญชีโฆษณาที่จะนำเข้า' using errcode = '22023'");
    expect(sql.indexOf("ไม่พบบัญชีโฆษณาที่จะนำเข้า")).toBeLessThan(sql.indexOf("c.config->>'source' = 'file'"));
  });

  it("มี rollback ที่คืนลายเซ็น 7 ตัว", () => {
    expect(down).toContain("drop function if exists public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb, boolean)");
    expect(down).toMatch(/create or replace function public\.ads_replace_daily_facts\(\s*p_run_id uuid, p_connection_id uuid, p_level text, p_from date, p_to date, p_rows jsonb, p_summary jsonb default '\{\}'::jsonb\s*\)/);
    expect(down).not.toContain("p_supersede_file");
  });

  it("rollback: grant ตัว 7 ตัวให้ service_role เท่านั้น · คืน check เดิมไม่มี openai", () => {
    expect(down).toMatch(/grant execute on function public\.ads_replace_daily_facts\(uuid, uuid, text, date, date, jsonb, jsonb\) to service_role/);
    expect(down).not.toMatch(/grant execute on function public\.ads_replace_daily_facts[^;]*to (anon|authenticated)/);
    expect(down).toMatch(/ad_provider_authorizations_provider_check\s+check \(provider in \('meta','google','tiktok','shopee'\)\)/);
    expect(down).not.toMatch(/check \(provider in \([^)]*'openai'/);
    expect(down).not.toContain("c.config->>'source' = 'file'");
  });
});
