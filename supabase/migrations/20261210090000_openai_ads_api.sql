-- 0018 — ChatGPT Ads API (provider 'openai')
-- spec: docs/superpowers/specs/2026-12-10-chatgpt-ads-api-design.md (หัวข้อ ฉ. ฐานข้อมูล)
--
-- ทำอะไร (3 ส่วน ไม่มีตารางใหม่ ไม่มีคอลัมน์ใหม่):
--   1) ad_provider_authorizations.provider ยอม 'openai' (ของเดิมครบ)
--   2) ads_replace_daily_facts เพิ่มพารามิเตอร์ท้าย p_supersede_file boolean default false
--      เป็น true = ลบแถว level='account' ที่มาจากไฟล์ (import_batch_id is not null) ของ connection นั้น
--      เฉพาะวันที่อยู่ใน p_rows แล้วเติม summary.superseded {rows, spend}
--   3) mkt_ads_import_facts รับเฉพาะ connection ที่ config->>'source' = 'file'
--
-- ผู้เรียกเก่าที่ส่ง 7 อาร์กิวเมนต์ยังทำงานเหมือนเดิม (ตัวที่ 8 มีค่าเริ่มต้น false)
-- จึง apply migration นี้ก่อน deploy ฟังก์ชันได้ปลอดภัย
-- ต้อง drop ลายเซ็น 7 ตัวเดิมทิ้ง ไม่งั้น PostgREST เจอ 2 overload แล้วเลือกไม่ได้
--
-- rollback: src/supabase/migrations/rollback/0018_down.sql

-- 1) authorization รับ 'openai'
-- ไม่เดาชื่อ constraint (ท่าเดียวกับ 20261008090000_ads_file_import.sql ที่ทำกับ ad_connections)
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
     where conrelid = 'public.ad_provider_authorizations'::regclass
       and contype = 'c'
       and pg_get_constraintdef(oid) ilike '%provider%'
  loop
    execute format('alter table public.ad_provider_authorizations drop constraint %I', c.conname);
  end loop;
end $$;

alter table ad_provider_authorizations add constraint ad_provider_authorizations_provider_check
  check (provider in ('meta','google','tiktok','shopee','openai'));

-- 2) ads_replace_daily_facts: เพิ่ม p_supersede_file (ตัวเก่า 7 พารามิเตอร์ถูกแทนที่)
drop function if exists public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb);

create or replace function public.ads_replace_daily_facts(
  p_run_id uuid, p_connection_id uuid, p_level text, p_from date, p_to date, p_rows jsonb, p_summary jsonb default '{}'::jsonb,
  p_supersede_file boolean default false
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  written integer;
  v_gone_rows integer := 0;
  v_gone_spend numeric := 0;
begin
  -- แทนแถวไฟล์ได้เฉพาะชุด level ad: ถ้า level อื่น การลบชุดเดิมด้านล่างจะลบแถวไฟล์ทั้งช่วงไปก่อนแล้ว superseded จะรายงาน 0
  if p_supersede_file and p_level <> 'ad' then
    raise exception 'p_supersede_file ใช้ได้กับ level ad เท่านั้น' using errcode = '22023';
  end if;
  if p_level not in ('account', 'campaign', 'ad_group', 'ad') then
    raise exception 'LEVEL_INVALID' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 186 then
    raise exception 'SYNC_RANGE_INVALID' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'ROWS_INVALID' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.ad_sync_runs r
    where r.id = p_run_id and r.connection_id = p_connection_id and r.status = 'running'
  ) then
    raise exception 'RUN_NOT_RUNNING' using errcode = '55000';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) e
    where (e->>'fact_date')::date not between p_from and p_to
  ) then
    raise exception 'ROW_OUTSIDE_RANGE' using errcode = '22023';
  end if;

  delete from public.ad_daily_facts f
  where f.connection_id = p_connection_id and f.level = p_level and f.fact_date between p_from and p_to;

  insert into public.ad_daily_facts (
    connection_id, fact_date, level, campaign_id, campaign_name, ad_group_id, ad_group_name, ad_id, ad_name,
    spend, reach, impressions, clicks, link_clicks, leads, attributed_conversions, attributed_value,
    attribution_window, source_updated_at
  )
  select p_connection_id, x.fact_date, p_level,
    coalesce(x.campaign_id, ''), coalesce(x.campaign_name, ''), coalesce(x.ad_group_id, ''), coalesce(x.ad_group_name, ''),
    coalesce(x.ad_id, ''), coalesce(x.ad_name, ''),
    x.spend, x.reach, x.impressions, x.clicks, x.link_clicks, x.leads, x.attributed_conversions, x.attributed_value,
    x.attribution_window, now()
  from jsonb_to_recordset(p_rows) as x(
    fact_date date, campaign_id text, campaign_name text, ad_group_id text, ad_group_name text, ad_id text, ad_name text,
    spend numeric, reach bigint, impressions bigint, clicks bigint, link_clicks bigint, leads numeric,
    attributed_conversions numeric, attributed_value numeric, attribution_window text
  );
  get diagnostics written = row_count;

  -- เลื่อนขั้นจากไฟล์เป็น API: ลบแถวระดับบัญชีที่มาจากไฟล์ เฉพาะวันที่ชุดใหม่มี (วันอื่นของไฟล์อยู่ต่อ)
  -- ต้องอยู่หลัง get diagnostics ด้านบน ไม่งั้น row_count จะเป็นของคำสั่งนี้แทน
  if p_supersede_file then
    with gone as (
      delete from public.ad_daily_facts f
      where f.connection_id = p_connection_id and f.level = 'account' and f.import_batch_id is not null
        and f.fact_date in (select distinct (e->>'fact_date')::date from jsonb_array_elements(p_rows) e)
      returning f.spend
    )
    select count(*), coalesce(sum(spend), 0) into v_gone_rows, v_gone_spend from gone;
  end if;

  update public.ad_sync_runs
  set status = 'success', rows_written = written, finished_at = now(),
      summary = coalesce(p_summary, '{}'::jsonb)
        || case when p_supersede_file
             then jsonb_build_object('superseded', jsonb_build_object('rows', v_gone_rows, 'spend', v_gone_spend))
             else '{}'::jsonb end,
      error_code = null, error_detail = null
  where id = p_run_id;

  update public.ad_connections
  set status = 'connected', last_success_at = now(), last_error_code = null, last_error_at = null
  where id = p_connection_id;

  return written;
end $$;

revoke execute on function public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.ads_replace_daily_facts(uuid, uuid, text, date, date, jsonb, jsonb, boolean) to service_role;

-- 3) mkt_ads_import_facts: ต่อจากเช็ค team lead เพิ่มเช็คว่าเป็นบัญชีแบบไฟล์
-- ลายเซ็น/security definer/search_path/สิทธิ์ (authenticated) คงเดิมจาก 20261008090000 — create or replace ไม่แตะ grant
create or replace function mkt_ads_import_facts(p_batch jsonb, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_connection uuid := (p_batch->>'connection_id')::uuid;
  v_actor text;
  v_from date := (p_batch->>'date_from')::date;
  v_to date := (p_batch->>'date_to')::date;
  v_outside integer;
  v_batch_id uuid;
  v_before integer;
  v_after integer;
  v_rows integer;
begin
  if not public.mkt_is_team_lead() then
    raise exception 'นำเข้าค่าแอดได้เฉพาะ Team Lead' using errcode = '42501';
  end if;
  if v_connection is null or not exists (select 1 from public.ad_connections c where c.id = v_connection) then
    raise exception 'ไม่พบบัญชีโฆษณาที่จะนำเข้า' using errcode = '22023';
  end if;
  if not exists (select 1 from public.ad_connections c where c.id = v_connection and c.config->>'source' = 'file') then
    raise exception 'บัญชีนี้ดึงค่าแอดผ่าน API แล้ว นำเข้าไฟล์ไม่ได้' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_array_length(p_rows) = 0 then
    raise exception 'ไม่มีแถวให้นำเข้า' using errcode = '22023';
  end if;

  -- แถวที่หลุดนอกช่วงวันที่ประกาศไว้ = เขียนทับวันที่ไม่ได้ตั้งใจ (กติกาเดียวกับ ads_replace_daily_facts)
  select count(*) into v_outside from jsonb_array_elements(p_rows) as r
   where (r->>'fact_date')::date < v_from or (r->>'fact_date')::date > v_to;
  if v_outside > 0 then
    raise exception 'มี % แถวที่วันอยู่นอกช่วง % ถึง %', v_outside, v_from, v_to using errcode = '22023';
  end if;

  select p.id into v_actor from public.mkt_profile p where p.auth_user_id = (select auth.uid());

  insert into public.ad_import_batches
    (provider, connection_id, file_name, file_hash, date_from, date_to, row_count, spend_total, imported_by)
  values (
    p_batch->>'provider',
    v_connection,
    coalesce(p_batch->>'file_name', ''),
    p_batch->>'file_hash',
    v_from,
    v_to,
    coalesce((p_batch->>'row_count')::integer, 0),
    coalesce((p_batch->>'spend_total')::numeric, 0),
    v_actor
  )
  returning id into v_batch_id;

  select count(*) into v_before from public.ad_daily_facts
   where connection_id = v_connection and level = 'account';

  insert into public.ad_daily_facts (connection_id, fact_date, level, spend, import_batch_id, source_updated_at)
  select v_connection, (r->>'fact_date')::date, 'account', (r->>'spend')::numeric, v_batch_id, now()
    from jsonb_array_elements(p_rows) as r
  on conflict (connection_id, fact_date, level, campaign_id, ad_group_id, ad_id)
  do update set spend = excluded.spend,
                import_batch_id = excluded.import_batch_id,
                source_updated_at = excluded.source_updated_at,
                ingested_at = now();

  select count(*) into v_after from public.ad_daily_facts
   where connection_id = v_connection and level = 'account';

  v_rows := jsonb_array_length(p_rows);
  return jsonb_build_object('batch_id', v_batch_id, 'inserted', v_after - v_before, 'updated', v_rows - (v_after - v_before));
end;
$$;
