import { afterAll, beforeAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { summarizeFacts } from "../supabase/functions/_shared/metaInsights.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const migration = (name) => read("src/supabase/migrations/" + name + ".sql");
const start = "2026-12-05", end = "2026-12-07";
const original = [100, 200, 300].map((spend, i) => ({
  fact_date: "2026-12-0" + (i + 5), level: "ad", campaign_id: "c", ad_group_id: "g", ad_id: "a",
  spend, clicks: 20, impressions: 120, leads: 5,
}));
const partial = [original[0], original[2]];
const db = new PGlite();
const query = async (sql, params) => (await db.query(sql, params)).rows;

// In-memory Postgres only. Use the project's actual data tables, run constraints and
// replacement function. Stub only the unrelated auth, brand and file owner tables.
async function bootstrap() {
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(id uuid primary key);
    create table mkt_brand(id text primary key);
    insert into mkt_brand values ('test');
    create table mkt_profile(id text primary key);
    create table ad_provider_authorizations(id uuid primary key, provider text);
  `);
  const tables = migration("0005_ads_data");
  await db.exec(tables.slice(tables.indexOf("create table if not exists ad_connections"), tables.indexOf("create table if not exists business_daily_facts")));
  await db.exec(migration("0010_ads_sync_worker"));
  await db.exec(migration("0015_ads_file_import").split("alter table ad_authorized_accounts add column")[0]);
  await db.exec(migration("0018_openai_ads_api").split("create or replace function mkt_ads_import_facts")[0]);
}

async function account(provider = "meta") {
  const [row] = await query(`insert into ad_connections (provider, brand_id, external_account_id)
    values ($1, 'test', gen_random_uuid()::text) returning id`, [provider]);
  return row.id;
}
async function begin(id, from = start, to = end) {
  const [row] = await query(`insert into ad_sync_runs (connection_id, mode, range_from, range_to, status)
    values ($1, 'backfill', $2, $3, 'running') returning id`, [id, from, to]);
  return row.id;
}
async function write(id, run, rows, { from = start, to = end, summary = summarizeFacts(rows), supersede = false } = {}) {
  const [row] = await query(`select public.ads_replace_daily_facts($1, $2, 'ad', $3, $4, $5, $6, $7) as written`,
    [run, id, from, to, JSON.stringify(rows), JSON.stringify(summary), supersede]);
  return row.written;
}
const saved = (id) => query("select * from ad_daily_facts where connection_id = $1 order by fact_date, ad_id", [id]);
const total = (rows) => rows.reduce((sum, row) => sum + Number(row.spend), 0);

const guarded = read("supabase/migrations/20261214090000_ads_sync_completeness.sql");
const rollback = migration("rollback/0022_down");
const status = async (id) => (await query("select status, rows_written, summary from ad_sync_runs where id = $1", [id]))[0];

beforeAll(async () => {
  await bootstrap();
  await db.exec(guarded);
  await setupOptimize();
}, 20000);
afterAll(() => db.close());

it("ships identical SQL for both migration paths and keeps the RPC restricted to the worker", async () => {
  expect(guarded).toBe(migration("0022_ads_sync_completeness"));
  const [access] = await query(`select
    has_function_privilege('anon', oid, 'execute') as anonymous,
    has_function_privilege('authenticated', oid, 'execute') as member,
    has_function_privilege('service_role', oid, 'execute') as worker, prosecdef as definer
    from pg_proc where proname = 'ads_replace_daily_facts'`);
  expect(access).toEqual({ anonymous: false, member: false, worker: true, definer: false });
});

it.each(["meta", "google", "openai"])("preserves all 600 and the writing run when %s returns only days 5 and 7", async (provider) => {
  const id = await account(provider);
  const supersede = provider === "openai";
  for (let i = 0; i < 2; i++) expect(await write(id, await begin(id), original, { supersede })).toBe(3);
  const prior = await saved(id);
  const run = await begin(id);
  await expect(write(id, run, partial, { supersede })).rejects.toThrow("SYNC_PARTIAL_RESULT");
  expect(await saved(id)).toEqual(prior);
  expect(total(prior)).toBe(600);
  expect(await status(run)).toMatchObject({ status: "running", rows_written: 0 });
  const [stored] = await query("select last_success_at from ad_connections where id = $1", [id]);
  expect(stored.last_success_at).toEqual(prior[0].source_updated_at);
});

it("checks individual keys even when row counts, days and totals are unchanged", async () => {
  const id = await account();
  const second = { ...original[1], ad_id: "b" };
  await write(id, await begin(id), [...original, second]);
  const run = await begin(id);
  for (const patch of [{ ad_id: "x" }, { ad_group_id: "x" }, { campaign_id: "x" }]) {
    await expect(write(id, run, [...original, { ...second, ...patch }])).rejects.toThrow("SYNC_PARTIAL_RESULT");
  }
  expect(total(await saved(id))).toBe(800);
});

it("keeps missing costs and conversions distinct from explicit corrections and zeros", async () => {
  const id = await account();
  await write(id, await begin(id), original);
  const run = await begin(id);
  for (const field of ["spend", "leads", "clicks", "impressions"]) {
    const incomplete = original.map((r, i) => i === 1 ? { ...r, [field]: null } : r);
    await expect(write(id, run, incomplete)).rejects.toThrow("SYNC_PARTIAL_RESULT");
  }
  const corrected = original.map((row, i) => ({ ...row, spend: i === 1 ? 0 : row.spend - 10, leads: 0 }));
  const summary = { ...summarizeFacts(corrected), leadEvent: "lead" };
  await write(id, run, corrected, { summary });
  expect(total(await saved(id))).toBe(380);
  expect(await status(run)).toMatchObject({ status: "success", summary });
  const [check] = await query(`select bool_and(f.source_updated_at = r.finished_at) as matches
    from ad_daily_facts f join ad_sync_runs r on r.connection_id = f.connection_id where r.id = $1`, [run]);
  expect(check.matches).toBe(true);
});

it("does not borrow a day from another account or require delivery on never-seen dates", async () => {
  const a = await account(), b = await account();
  await write(a, await begin(a), partial);
  await write(b, await begin(b), original);
  await write(a, await begin(a), partial);
  const day = { from: start, to: start };
  await write(a, await begin(a, start, start), [original[0]], day);
  expect(total(await saved(a))).toBe(400);
  expect(total(await saved(b))).toBe(600);
  const empty = await account();
  expect(await write(empty, await begin(empty), [])).toBe(0);
  await expect(write(b, await begin(b), [])).rejects.toThrow("SYNC_EMPTY_RESULT");
});

it("checks run identity, exact range, input scope and the summary before replacing rows", async () => {
  const id = await account(), other = await account();
  const run = await begin(id);
  await expect(write(other, run, original)).rejects.toThrow("RUN_NOT_RUNNING");
  await expect(write(id, run, [original[0]], { to: start })).rejects.toThrow("SYNC_RANGE_INVALID");
  await expect(write(id, run, [{ ...original[0], fact_date: "2026-12-08" }])).rejects.toThrow("ROW_OUTSIDE_RANGE");
  await expect(write(id, run, [{ ...original[0], connection_id: other }])).rejects.toThrow("ROW_OUTSIDE_SCOPE");
  await expect(write(id, run, [{ ...original[0], level: "account" }])).rejects.toThrow("ROW_OUTSIDE_SCOPE");
  for (const summary of [{ rows: 4 }, { days: 2 }, { spend: 599 }, { leads: 16 }]) {
    await expect(write(id, run, original, { summary })).rejects.toThrow("SYNC_PARTIAL_RESULT");
  }
  expect(await saved(id)).toEqual([]);
  await write(id, run, original);
  await expect(write(id, run, original)).rejects.toThrow("RUN_NOT_RUNNING");
});

async function importDay(id, day, spend) {
  await query(`with batch as (
    insert into ad_import_batches (provider,connection_id,file_hash,date_from,date_to)
    select provider,id,gen_random_uuid()::text,$2,$2 from ad_connections where id = $1 returning id
  ) insert into ad_daily_facts (connection_id,fact_date,level,spend,import_batch_id)
    select $1,$2,'account',$3,id from batch`, [id, day, spend]);
}
it("does not replace a paid ChatGPT file day with a short delivery or erase unrelated file days", async () => {
  const id = await account("openai");
  await importDay(id, start, 100);
  await importDay(id, end, 300);
  const run = await begin(id);
  const before = await saved(id);
  for (const spend of [null, 0, 50]) {
    await expect(write(id, run, [{ ...original[0], spend }], { supersede: true })).rejects.toThrow("SYNC_PARTIAL_RESULT");
    expect(await saved(id)).toEqual(before);
  }
  const rows = [{ ...original[0], spend: 40 }, { ...original[0], ad_id: "b", spend: 60 }];
  await write(id, run, rows, { supersede: true });
  expect((await saved(id)).map((r) => r.level)).toEqual(["ad", "ad", "account"]);
  expect(await status(run)).toMatchObject({ summary: { superseded: { rows: 1, spend: 100 } } });
});

it("prevents double counting an existing Google file day and allows API data on other dates", async () => {
  const id = await account("google");
  await importDay(id, start, 100);
  const run = await begin(id);
  await expect(write(id, run, original)).rejects.toThrow("SYNC_PARTIAL_RESULT");
  expect(await write(id, run, original.slice(1))).toBe(2);
  expect(total(await saved(id))).toBe(600);
  expect((await saved(id)).map((row) => row.level)).toEqual(["account", "ad", "ad"]);
});

it("rolls back a duplicate-key failure, then allows the complete retry", async () => {
  const id = await account();
  await write(id, await begin(id), original);
  const prior = await saved(id);
  const run = await begin(id);
  await expect(write(id, run, [...original, original[0]])).rejects.toMatchObject({ code: "23505" });
  expect(await saved(id)).toEqual(prior);
  expect(await write(id, run, original)).toBe(3);
});

it("can restore the previous RPC and reapply the guard without rewriting the data", async () => {
  const id = await account();
  await write(id, await begin(id), original);
  const prior = await saved(id);
  await db.exec(rollback);
  expect(await saved(id)).toEqual(prior);
  await db.exec(guarded);
  await db.exec(guarded);
  await expect(write(id, await begin(id), partial)).rejects.toThrow("SYNC_PARTIAL_RESULT");
  expect(await saved(id)).toEqual(prior);
});

// Pin the business clock for the authorized one-off date window. No external services.
const fixtureClock = sql => sql.replaceAll("(now() at time zone 'Asia/Bangkok')::date","date '2026-12-16'");
const event = "messaging_conversation_started_7d";
async function setupOptimize() {
  await db.exec(`
    alter table mkt_profile add column role text, add column active boolean, add column display_name text, add column auth_user_id uuid;
    insert into mkt_profile values ('u','team_lead',true,'Team lead',gen_random_uuid());
    create function auth.uid() returns uuid language sql as 'select auth_user_id from public.mkt_profile limit 1';
    create table public.ad_setting_snapshots(connection_id uuid, campaign_id text);
    create table public.business_daily_facts (brand_id text,source text,fact_date date,orders integer,
      orders_new integer,qualified_leads integer,gross_revenue numeric,revenue_new numeric,orders_split_known boolean);
    insert into public.business_daily_facts values ('test','crm','2026-12-05',3,2,4,500,300,true),
      ('test','tmk','2026-12-06',1,null,0,500,null,null);
  `);
  for (const [stamp,seq,name] of [["090000","0025","history"],["091000","0026","team"],["092000","0027","outcomes"]]) {
    const sql = read("supabase/migrations/20261216" + stamp + "_optimize_" + name + ".sql");
    expect(migration(seq + "_optimize_" + name)).toBe(sql);
    await db.exec(fixtureClock(sql));
  }
}
const repair = async (id, rows, apply, day=start) => (await query(
  "select public.mkt_repair_ad_day($1,$2,$3,$4,$5) as state", [id,day,JSON.stringify(rows),event,apply]))[0].state;
async function activeAds() {
  const id = await account();
  await write(id, await begin(id), original);
  return id;
}
it("guards the dated service repair, archives the previous ad and does not mark today's sync fresh", async () => {
  const [access] = await query(`select has_function_privilege('authenticated',oid,'execute') as member,
    has_function_privilege('service_role',oid,'execute') as worker from pg_proc where proname='mkt_repair_ad_day'`);
  expect(access).toEqual({ member:false, worker:true });
  const id = await activeAds();
  const before = await saved(id);
  const rows = [{ ...original[0], leads:8 }];
  await expect(repair(id, rows, true, "2026-10-31")).rejects.toThrow("INVALID_REPAIR_SCOPE");
  expect(await repair(id, [{ ...rows[0], ad_id:"b" }], true)).toBe("key_conflict");
  expect(await repair(id, rows, false)).toBe("ready");
  expect(await saved(id)).toEqual(before);
  expect(await repair(id, rows, true)).toBe("repaired");
  expect(await repair(id, rows, true)).toBe("saved");
  const [proof] = await query(`select h.rows_before->0->>'id' as original,r.summary->>'leadEvent' as event,
    f.source_updated_at=r.finished_at as paired, f.leads::int, c.last_success_at<f.source_updated_at as preserved
    from ads_ops.history_originals h join public.ad_sync_runs r on r.id=h.repair_run
    join public.ad_daily_facts f on f.connection_id=h.connection_id join public.ad_connections c on c.id=h.connection_id
    where h.connection_id=$1 and f.fact_date=h.fact_date`,[id]);
  expect(proof).toEqual({ original:before[0].id, event, paired:true, leads:8, preserved:true });
  expect((await saved(id)).slice(1)).toEqual(before.slice(1));
});
it("keeps both higher and lower conflicting Google file totals and rolls back a failed repair", async () => {
  const id = await account("google");
  await query("update ad_connections set status='connected' where id=$1",[id]);
  await importDay(id,start,100);
  for (const spend of [90,110]) expect(await repair(id,[{ ...original[0], spend }],true)).toBe("cost_conflict");
  const half = { ...original[0], spend:50 };
  await expect(repair(id,[half,half],true)).rejects.toThrow();
  expect((await saved(id))[0].level).toBe("account");
  expect(await repair(id,[original[0]],true)).toBe("repaired");
  expect((await saved(id)).map(x=>x.level)).toEqual(["ad"]);
});
const board = async (action="read",input={},period=start) => (await query(
  "select mkt_optimize_board($1,$2,$3) as board",[period,action,JSON.stringify(input)]))[0].board;
it("persists scoped team review, rejects stale undo, enforces role and withdraws logged interventions", async () => {
  const id = await activeAds();
  const identity = { connection:id, campaign:"c" };
  const request = { ...identity, key:"a".repeat(64), signature:"b".repeat(64) };
  const review = await board("review",request);
  expect(review.checks[0].name).toBe("Team lead");
  expect((await board("read",{},end)).checks).toHaveLength(0);
  await expect(board("review",request)).rejects.toThrow("BOARD_CHANGED");
  await expect(board("undo",request)).rejects.toThrow("BOARD_CHANGED");
  expect((await board("undo",{...request,version:review.checks[0].at})).checks).toHaveLength(0);
  const logged = await board("log",{...identity,day:start,kind:"creative",detail:"new image"});
  expect(logged.actions[0]).toMatchObject({ day:start,account:id,kind:"creative" });
  expect((await board("void",{id:logged.actions[0].id})).actions).toHaveLength(0);
  await expect(board("log",{...identity,day:"2026-12-17",kind:"target",detail:"test"})).rejects.toThrow("BAD_DAY");
  const rules = {...review.rules,min:15};
  expect((await board("rules",{rules,version:review.version})).rules.min).toBe(15);
  await expect(board("rules",{rules,version:review.version})).rejects.toThrow("BOARD_CHANGED");
  try {
    await db.exec("update mkt_profile set role='viewer'");
    await expect(board("review",request)).rejects.toThrow("READ_ONLY");
    await db.exec("update mkt_profile set active=false");
    await expect(board()).rejects.toThrow("MEMBER_REQUIRED");
  } finally { await db.exec("update mkt_profile set active=true,role='team_lead'"); }
});
it("limits confirmed sales across accounts by day, new and existing, rejects duplicates and flags corrections", async () => {
  const id = await activeAds(), other = await activeAds();
  const outcomes = async (account, input=null) => (await query(
    "select mkt_campaign_outcomes($1,'c',$2,$3,$4) as dates",[account,start,end,input && JSON.stringify(input)]))[0].dates;
  const record = { action:"confirm",day:start,orders:2,new_orders:1,gross:300,new_gross:100,costs:50,refunds:0,qualified:2,reference:"CRM-1" };
  try {
    await db.exec("update mkt_profile set role='performance_marketer'");
    await expect(outcomes(id,record)).rejects.toThrow("TEAM_LEAD_REQUIRED");
  } finally { await db.exec("update mkt_profile set role='team_lead'"); }
  const rows = await outcomes(id,record);
  const day = rows.find(d=>d.day===start);
  expect(day).toMatchObject({spend:100,valid:true,record:{orders:2}});
  expect(rows.find(d=>d.source==="tmk")).toMatchObject({ quality:false,split:false,record:null });
  await expect(outcomes(id,record)).rejects.toThrow("OUTCOME_CHANGED");
  await expect(outcomes(other,record)).rejects.toThrow();
  await expect(outcomes(other,{...record,reference:"CRM-2",orders:1,new_orders:0,gross:100,new_gross:0})).rejects.toThrow("OVER_SOURCE_TOTAL");
  await expect(outcomes(other,{...record,reference:"CRM-3",orders:1,new_orders:1,gross:50,new_gross:50,qualified:3})).rejects.toThrow("OVER_SOURCE_TOTAL");
  expect((await outcomes(other)).every(d=>!d.record)).toBe(true);
  await db.exec("update business_daily_facts set orders=1 where source='crm'");
  expect((await outcomes(id)).find(d=>d.day===start).valid).toBe(false);
  expect((await outcomes(id,{action:"withdraw",day:start,version:day.record.version})).every(d=>!d.record)).toBe(true);
});
