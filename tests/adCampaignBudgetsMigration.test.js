/* migration 0020 — ad_campaign_budgets (แผน Optimize งาน 2)
   อ่านไฟล์เป็นข้อความ (แบบเดียวกับ openaiAdsMigration.test.js) — ไม่แตะฐานข้อมูล */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
const timestamped = read("../supabase/migrations/20261211090000_ad_campaign_budgets.sql");
const numbered = read("../src/supabase/migrations/0020_ad_campaign_budgets.sql");
const down = read("../src/supabase/migrations/rollback/0020_down.sql");
const sql = timestamped;

describe("migration 0020 — ad_campaign_budgets", () => {
  it("สองสำเนาเหมือนกันทุกไบต์", () => expect(numbered).toBe(timestamped));

  it("ตาราง + คอลัมน์ตาม BudgetRow · ผูก connection แบบ cascade", () => {
    expect(sql).toMatch(/create table public\.ad_campaign_budgets \(/);
    expect(sql).toMatch(/connection_id uuid not null references public\.ad_connections\(id\) on delete cascade/);
    for (const col of ["campaign_id text not null", "campaign_name text", "status text", "effective_status text",
      "daily_budget numeric(14,2)", "lifetime_budget numeric(14,2)", "budget_remaining numeric(14,2)",
      "start_time timestamptz", "stop_time timestamptz", "reach_7d bigint", "frequency_7d numeric(8,4)",
      "learning boolean not null default false", "observed_at timestamptz not null default now()"]) expect(sql).toContain(col);
    expect(sql).toMatch(/budget_level text not null check \(budget_level in \('campaign','adset'\)\)/);
    expect(sql).toMatch(/check \(daily_budget is null or daily_budget >= 0\)/);
  });

  it("มี unique (connection_id, campaign_id, observed_at)", () =>
    expect(sql).toMatch(/unique \(connection_id, campaign_id, observed_at\)/));

  it("RLS เปิด + policy อ่านอย่างเดียวของ authenticated", () => {
    expect(sql).toContain("alter table public.ad_campaign_budgets enable row level security;");
    expect(sql).toMatch(/create policy ad_campaign_budgets_read on public\.ad_campaign_budgets for select to authenticated using \(true\);/);
    expect(sql).not.toMatch(/create policy[^;]*ad_campaign_budgets[^;]*for (all|insert|update|delete)/);
  });

  it("ไม่ grant เขียนให้ authenticated/anon · ถอนสิทธิ์เขียนที่ Supabase ให้อัตโนมัติ", () => {
    expect(sql).not.toMatch(/grant[^;]*(insert|update|delete)[^;]*to[^;]*(anon|authenticated)/);
    expect(sql).toContain("revoke insert, update, delete, truncate on public.ad_campaign_budgets from anon, authenticated;");
  });

  it("อยู่ในทรานแซกชันเดียว", () => {
    expect(sql.trim().startsWith("--")).toBe(true);
    expect(sql).toMatch(/\nbegin;\n/);
    expect(sql.trim().endsWith("commit;")).toBe(true);
  });

  it("rollback drop table if exists public.ad_campaign_budgets", () => {
    expect(down).toContain("drop table if exists public.ad_campaign_budgets;");
    expect(down).toMatch(/\nbegin;\n/);
  });
});
