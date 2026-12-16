-- Single read-only statement, shared by the linked database and the PGlite reference.
-- Compare definitions without exporting rows, function bodies, or connection details.
with tables as (
  select c.relname as name, md5(jsonb_build_array(
    c.relrowsecurity, c.relforcerowsecurity,
    (select jsonb_agg(jsonb_build_array(a.attname, format_type(a.atttypid,a.atttypmod),
            a.attnotnull, a.attidentity, pg_get_expr(d.adbin,d.adrelid)) order by a.attnum)
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
    -- PG18 also lists NOT NULL constraints here. Both versions expose attnotnull above.
    (select jsonb_agg(jsonb_build_array(conname, pg_get_constraintdef(oid), convalidated)
           order by conname collate "C") from pg_constraint where conrelid=c.oid and contype<>'n'),
    (select jsonb_agg(jsonb_build_array(pg_get_indexdef(indexrelid),indisvalid,indisready)
           order by pg_get_indexdef(indexrelid) collate "C") from pg_index where indrelid=c.oid),
    (select jsonb_agg(jsonb_build_array(policyname,roles,cmd,permissive,qual,with_check)
           order by policyname collate "C") from pg_policies where schemaname='public' and tablename=c.relname),
    (select jsonb_agg(has_table_privilege(r,c.oid,p) order by r collate "C", p collate "C")
      from unnest(array['anon','authenticated','service_role']) r
      cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE']) p)
  )::text) as signature
  from pg_class c where c.relkind='r' and ((c.relnamespace='public'::regnamespace
    and c.relname in ('ad_campaign_budgets','ad_setting_snapshots','ad_account_snapshots',
                      'ad_billing_reviews','ad_billing_charges','ad_sales_goals','business_daily_facts'))
    or (c.relnamespace='ads_ops'::regnamespace and c.relname in
      ('history_originals','team_checks','team_rules','campaign_actions','campaign_outcomes',
       'page_links','page_scans','page_posts','post_sales')))
), routines as (
  select p.proname as name, md5(jsonb_agg(jsonb_build_array(
    pg_get_function_arguments(p.oid), pg_get_function_result(p.oid), p.prosrc,
    p.prosecdef, p.proconfig, p.provolatile, p.proisstrict, l.lanname,
    case when p.proname <> 'mkt_billing_review_add' then has_function_privilege('anon',p.oid,'EXECUTE') end,
    has_function_privilege('authenticated',p.oid,'EXECUTE'), has_function_privilege('service_role',p.oid,'EXECUTE')
  ) order by pg_get_function_arguments(p.oid) collate "C")::text) as signature
  from pg_proc p join pg_language l on l.oid=p.prolang
  where p.pronamespace='public'::regnamespace and p.proname in (
    'mkt_is_team_lead','mkt_billing_review_add','ads_replace_daily_facts','mkt_ads_import_facts',
    'record_ad_settings','mkt_save_ads_control','mkt_repair_ad_day','mkt_optimize_board','mkt_campaign_outcomes',
    'ads_link_page','ads_page_targets','ads_page_snapshot','mkt_post_sale','mkt_optimize_evidence')
  group by p.proname
), constraints as (
  select conname as name, md5(jsonb_build_array(pg_get_constraintdef(oid),convalidated)::text) as signature
  from pg_constraint where (conrelid,conname) in (
    ('public.ad_provider_authorizations'::regclass,'ad_provider_authorizations_provider_check'),
    ('public.ad_sales_goals'::regclass,'ad_sales_goals_brand_id_fkey'),
    ('public.ad_creatives'::regclass,'ad_creatives_effective_status_shape'))
), objects as (
  select * from tables union all select * from routines union all select * from constraints
  union all
  select c.relname, md5(jsonb_build_array(pg_get_viewdef(c.oid),
    has_table_privilege('anon',c.oid,'SELECT'), has_table_privilege('authenticated',c.oid,'SELECT'))::text)
    from pg_class c where c.relnamespace='ads_ops'::regnamespace
      and c.relname in ('outcome_limits','page_targets','story_candidates') and c.relkind='v'
  union all
  select 'ad_creatives_by_story',md5(jsonb_build_array(pg_get_indexdef(indexrelid),indisvalid,indisready)::text)
    from pg_index where indexrelid=to_regclass('public.ad_creatives_by_story')
  union all
  select 'effective_status', md5(jsonb_build_array(format_type(atttypid,atttypmod),attnotnull,atthasdef)::text)
  from pg_attribute where attrelid='public.ad_creatives'::regclass and attname='effective_status' and not attisdropped
)
select current_setting('transaction_read_only') as read_only,
  (select array_agg(version order by version) from supabase_migrations.schema_migrations) as versions,
  (select jsonb_object_agg(name,signature) from objects) as objects,
  has_function_privilege('anon', to_regprocedure('public.mkt_billing_review_add(jsonb)'), 'EXECUTE') as anonymous_billing,
  has_sequence_privilege('service_role', to_regclass('public.ad_setting_snapshots_id_seq'), 'USAGE') as settings_sequence;
