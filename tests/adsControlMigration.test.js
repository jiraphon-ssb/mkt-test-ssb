import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const sql = read("supabase/migrations/20261214100000_mkt_save_ads_control.sql");
it("แยก RPC ตั้งค่าออกจากบอร์ด ตรวจสิทธิ์ และป้องกันการทับค่าจากแท็บเก่า", async () => {
  expect(sql).toBe(read("src/supabase/migrations/0023_mkt_save_ads_control.sql"));
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql as $$select '10000000-0000-0000-0000-000000000000'::uuid$$;
      create table public.mkt_settings (id int primary key, ads_control jsonb, board text);
      insert into public.mkt_settings values (1,'{}','keep');
      create table public.mkt_profile (auth_user_id uuid, active boolean, role text);
      insert into public.mkt_profile values (auth.uid(),true,'creator');
    `);
    await db.exec(sql);
    const save = (target, expected = {}) => db.query("select mkt_save_ads_control($1,$2) as saved", [JSON.stringify(target), JSON.stringify(expected)]);
    await db.exec("set role authenticated");
    await expect(save({})).rejects.toThrow("TEAM_LEAD_REQUIRED");
    await db.exec("reset role; update public.mkt_profile set role='team_lead'; set role authenticated");
    const target = { rules: { staleHours: 33 } };
    expect((await save(target)).rows[0].saved).toEqual(target);
    expect((await save(target)).rows[0].saved).toEqual(target);
    await expect(save({ rules: { staleHours: 40 } })).rejects.toThrow("ADS_CONTROL_CONFLICT");
    await expect(save([], target)).rejects.toThrow("ADS_CONTROL_INVALID");
    await db.exec("reset role; set role anon");
    await expect(save(target)).rejects.toThrow(/permission denied/);
    await db.exec("reset role");
    expect((await db.query("select * from public.mkt_settings")).rows).toEqual([{ id: 1, ads_control: target, board: "keep" }]);
    await db.exec(read("src/supabase/migrations/rollback/0023_down.sql"));
  } finally { await db.close(); }
}, 20000);
