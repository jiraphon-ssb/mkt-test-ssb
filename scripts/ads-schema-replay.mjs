import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

export const root = "supabase/migrations/";
export const legacy = "src/supabase/migrations/";
export const migrations = readdirSync(root).filter((name) => name.endsWith(".sql")).sort();
export async function apply(db, path) {
  const sql = readFileSync(path, "utf8").replace(/^create extension if not exists (pg_net|pg_cron);$/gmi, "");
  try {
    await db.exec(sql);
  } catch (error) {
    throw new Error(path + " @ " + error.position + " " + error.message);
  }
}

// Local, empty PostgreSQL. Stub only Supabase-owned services and the cron
// registry. Nothing can issue an HTTP request or execute a scheduled job.
export async function withDatabase(paths, check) {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create role service_role bypassrls;
      create schema supabase_migrations;
      create table supabase_migrations.schema_migrations (version text primary key);
      create schema auth;
      grant usage on schema auth to authenticated, anon, service_role;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean);
      create table storage.objects (bucket_id text, name text);
      create schema cron;
      create table cron.job (jobname text primary key, schedule text, command text);
      create function cron.schedule(text,text,text) returns int language sql as $$
        insert into cron.job values ($1,$2,$3) returning 1
      $$;
      create function cron.unschedule(text) returns boolean language sql as $$
        delete from cron.job where jobname = $1 returning true
      $$;
      alter default privileges in schema public grant execute on functions to service_role;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    `);
    for (const path of paths) await apply(db, path);
    return await check(db);
  } finally { await db.close(); }
}
