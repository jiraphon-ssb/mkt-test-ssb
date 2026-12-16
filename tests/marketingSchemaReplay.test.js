import { expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { DAILY_CRON_EXPRS } from "../supabase/functions/_shared/dailySchedule.js";
import { apply, legacy, migrations, root, withDatabase } from "../scripts/ads-schema-replay.mjs";
import { inspectSchema, referenceSchemas, reviewMigrations } from "../scripts/check-ads-migrations.mjs";

it("สร้างฐานใหม่จาก supabase/migrations ตามลำดับได้ครบ รวมสิทธิ์อ่านบิลและตารางงานเช้า", async () => {
  await withDatabase(migrations.map((name) => root + name), async (db) => {
    expect((await db.query("select schedule from cron.job order by jobname")).rows.map((r) => r.schedule)).toEqual(DAILY_CRON_EXPRS);
    await db.exec("select month_spend from ad_account_snapshots; select effective_status from ad_creatives;");
    const { rows } = await db.query(`select
      to_regclass('public.ad_billing_charges_account_reference_key') is not null as indexed,
      has_function_privilege('anon','public.mkt_billing_review_add(jsonb)','execute') as anonymous,
      has_table_privilege('authenticated','public.ad_billing_reviews','insert') as direct,
      has_table_privilege('authenticated','public.ad_billing_charges','truncate') as truncate_bills,
      has_function_privilege('authenticated','public.mkt_save_ads_control(jsonb,jsonb)','execute') as can_save`);
    expect(rows[0]).toEqual({ indexed: true, anonymous: false, direct: false, truncate_bills: false, can_save: true });
    await db.exec("insert into ad_billing_charges (amount) values (123); set role authenticated;");
    expect((await db.query("select * from ad_billing_charges")).rows).toEqual([]);
    await expect(db.query("select mkt_billing_review_add('{}')")).rejects.toThrow("FORBIDDEN");
  });
}, 30000);

it("ฐานที่มีบิล งบ และประวัติจากชุดเดิมยังเก็บข้อมูลครบเมื่ออัปเกรด ย้อนกลับ และติดตั้งซ้ำ", async () => {
  // The legacy SQL already created the two December tables. Replaying their CREATE TABLE would fail.
  const billing = "20260928120000_billing_creative_schema.sql";
  const legacyPaths = (pattern) => readdirSync(legacy).filter((name) => pattern.test(name)).sort().map((file) => legacy + file);
  const existing = migrations.filter((name) => name.slice(0, 14) <= "20261008160000")
    .flatMap((name) => name === billing ? legacyPaths(/^001[1-4]_.*\.sql$/) : [root + name]);
  existing.push(...legacyPaths(/^00(1[89]|2[01])_.*\.sql$/));
  const reference = await referenceSchemas();
  const previous = migrations.map((file) => file.slice(0, 14)).filter((v) => v <= "20261008160000" && v !== "20260928120000");
  await withDatabase(existing, async (db) => {
    const report = { ...await inspectSchema(db), read_only: "on", versions: previous };
    const optimize = ["20261216090000","20261216091000","20261216092000","20261216100000"];
    const plan = reviewMigrations(report, reference);
    expect(plan).toEqual({
      status: "pending", recordExisting: ["20261210090000", "20261210120000", "20261211090000", "20261211120000"],
      install: ["20260928120000", "20261214090000", "20261214100000", "20261215090000", ...optimize],
    });
    // No actions should be suggested when any prerequisite is inconsistent.
    for (const drift of [
      { read_only: "off" }, { settings_sequence: false }, { versions: previous.slice(1) },
      { versions: [...previous, "20990101000000"] }, { versions: [...previous, "20261214090000"] },
      { versions: [...previous, "20260928120000"] },
      { objects: { ...report.objects, record_ad_settings: "different" } },
      { objects: { ...report.objects, ad_campaign_budgets: undefined } },
      { objects: { ...report.objects, mkt_save_ads_control: "different" } },
      { objects: { ...report.objects, ad_sales_goals: reference.after.objects.ad_sales_goals } },
      { versions: [...previous, "20261215090000"] },
    ]) expect(reviewMigrations({ ...report, ...drift }, reference))
      .toMatchObject({ status: "blocked", recordExisting: [], install: [] });
    await db.exec("begin; alter table ad_setting_snapshots disable row level security");
    const changed = await inspectSchema(db);
    expect(reviewMigrations({ ...report, objects: changed.objects }, reference).blocked).toContain("ad_setting_snapshots");
    await db.exec("rollback");
    await db.exec(`
      insert into mkt_brand (id, name) values ('fixture', 'Sample');
      insert into ad_connections (provider, brand_id, external_account_id) values ('meta','fixture','123');
      insert into ad_campaign_budgets (connection_id,campaign_id,budget_level,daily_budget)
        select id,'C1','campaign',400 from ad_connections;
      insert into ad_setting_snapshots (connection_id,level,campaign_id,object_id,settings,observed_at,last_seen_at)
        select id,'campaign','C1','C1','{"status":"PAUSED"}',now(),now() from ad_connections;
      insert into ad_sales_goals (brand_id,month,sales_target) values ('fixture','2026-12-01',50000);
      insert into ad_account_snapshots (external_account_id,month_spend) values ('123','{"2026-12":100}');
      insert into ad_billing_charges (amount,external_account_id,reference) values (123,'123','sample');
      insert into ad_billing_reviews (month,external_account_id,verdict,reviewer) values ('2026-12-01','123','match','tester');
      insert into ad_daily_facts (connection_id,fact_date,level,campaign_id,ad_group_id,ad_id,leads,spend)
        select id,'2026-12-13','ad','C1','G1','A1',5,123 from ad_connections;
      insert into ad_sync_runs (connection_id,mode,status,range_from,range_to)
        select id,'incremental','success','2026-12-12','2026-12-14' from ad_connections;
    `);
    const tables = ["ad_campaign_budgets", "ad_setting_snapshots", "ad_sales_goals", "ad_account_snapshots",
      "ad_billing_charges", "ad_billing_reviews", "ad_daily_facts", "ad_sync_runs", "mkt_settings", "ad_connections", "cron.job"];
    const snapshot = async () => (await db.query(tables.map((table) =>
      `select '${table}' as name, jsonb_agg(to_jsonb(t) - array['leads_new_target','leads_old_target','deposits_new_target','deposits_old_target','orders_new_target','orders_old_target'] order by to_jsonb(t)) as records from ${table} t`
    ).join(" union all "))).rows;
    const before = await snapshot();
    const state = async () => (await db.query(`select
      has_function_privilege('anon','public.mkt_billing_review_add(jsonb)','execute') as anonymous,
      to_regprocedure('public.mkt_save_ads_control(jsonb,jsonb)') is not null as control,
      (select prosrc like '%SYNC_PARTIAL_RESULT%' from pg_proc where proname='ads_replace_daily_facts') as guarded
    `)).rows[0];
    expect(await state()).toMatchObject({ control: false, guarded: false });
    await apply(db, root + billing);
    const upgrade = async () => {
      await apply(db, root + "20261214090000_ads_sync_completeness.sql");
      await apply(db, root + "20261214100000_mkt_save_ads_control.sql");
      const migration = "20261215090000_customer_segment_goals.sql";
      expect(readFileSync(root + migration, "utf8")).toBe(readFileSync(legacy + "0024_customer_segment_goals.sql", "utf8"));
      const prior = { ...await inspectSchema(db), read_only: "on", versions: [...previous, ...plan.recordExisting, ...plan.install.slice(0, -1-optimize.length)] };
      expect(reviewMigrations(prior, reference)).toEqual({ status: "pending", recordExisting: [], install: ["20261215090000", ...optimize] });
      await apply(db, root + migration);
      expect((await db.query("select leads_new_target, orders_old_target, deposits_old_target from ad_sales_goals")).rows[0])
        .toEqual({ leads_new_target: null, orders_old_target: null, deposits_old_target: null });
      expect(await state()).toEqual({ anonymous: false, control: true, guarded: true });
      const ready = { ...await inspectSchema(db), read_only:"on", versions:[...prior.versions, "20261215090000"] };
      expect(reviewMigrations(ready,reference)).toEqual({status:"pending",recordExisting:[],install:optimize});
      for (const v of optimize) await apply(db,root + migrations.find(f => f.startsWith(v)));
      const installed = { ...await inspectSchema(db), read_only: "on", versions: [...previous, ...plan.recordExisting, ...plan.install] };
      expect(reviewMigrations(installed, reference)).toEqual({ status: "aligned", recordExisting: [], install: [] });
      expect(reviewMigrations({...installed,objects:{...installed.objects,mkt_post_sale:"wrong"}},reference))
        .toMatchObject({status:"blocked",recordExisting:[],install:[]});
      expect(await snapshot()).toEqual(before);
    };
    await upgrade();
    for (const n of ["0028","0027","0026","0025"]) await apply(db,legacy + "rollback/" + n + "_down.sql");
    await apply(db, legacy + "rollback/0024_down.sql");
    await apply(db, legacy + "rollback/0023_down.sql");
    await apply(db, legacy + "rollback/0022_down.sql");
    expect(await state()).toEqual({ anonymous: false, control: false, guarded: false });
    expect(await snapshot()).toEqual(before);
    await upgrade();
    await db.exec("update ad_sales_goals set leads_new_target = 0, orders_old_target = 1");
    await expect(apply(db, legacy + "rollback/0024_down.sql")).rejects.toThrow("Customer split data present");
    await expect(db.exec("update ad_sales_goals set deposits_old_target = -1")).rejects.toThrow();
    await db.exec("set role authenticated");
    await expect(db.exec("update ad_sales_goals set leads_new_target = 42")).rejects.toThrow();
    expect((await db.query("select leads_new_target::int as value from ad_sales_goals")).rows[0].value).toBe(0);
  });
}, 30000);
