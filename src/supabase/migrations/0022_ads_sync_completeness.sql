-- 0022 — Reject incomplete syncs before replacing known daily facts.
-- Same RPC signature, invoker rights and successful-run metadata as 0018.
create or replace function public.ads_replace_daily_facts(
  p_run_id uuid, p_connection_id uuid, p_level text, p_from date, p_to date, p_rows jsonb, p_summary jsonb default '{}'::jsonb,
  p_supersede_file boolean default false
) returns integer
language plpgsql security invoker set search_path = '' as $$
declare
  written integer;
  v_from date;
  v_to date;
  v_error text;
  v_gone_rows integer := 0;
  v_gone_spend numeric := 0;
begin
  -- แทนแถวไฟล์ได้เฉพาะชุด level ad: ถ้า level อื่น การลบชุดเดิมด้านล่างจะลบแถวไฟล์ทั้งช่วงไปก่อนแล้ว superseded จะรายงาน 0
  if p_supersede_file and p_level <> 'ad' then
    raise exception 'p_supersede_file ใช้ได้กับ level ad เท่านั้น' using errcode = '22023';
  end if;
  if p_level is null or p_level not in ('account', 'campaign', 'ad_group', 'ad') then
    raise exception 'LEVEL_INVALID' using errcode = '22023';
  end if;
  if p_from is null or p_to is null or p_from > p_to or p_to - p_from > 186 then
    raise exception 'SYNC_RANGE_INVALID' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_typeof(coalesce(p_summary, '{}'::jsonb)) <> 'object' then
    raise exception 'ROWS_INVALID' using errcode = '22023';
  end if;

  -- Freeze the run status through the write. A stale worker cannot finish a
  -- cancelled run or claim success for dates other than the ones it fetched.
  select r.range_from, r.range_to into v_from, v_to
    from public.ad_sync_runs r
    where r.id = p_run_id and r.connection_id = p_connection_id and r.status = 'running'
      and r.mode in ('incremental', 'backfill')
    for update;
  if not found then
    raise exception 'RUN_NOT_RUNNING' using errcode = '55000';
  end if;
  if v_from is distinct from p_from or v_to is distinct from p_to then
    raise exception 'SYNC_RANGE_INVALID' using errcode = '22023';
  end if;

  -- No write until the payload, its summary and the previous keys agree.
  -- Keep the same null-ID normalization as the table's unique key and INSERT.
  with incoming as materialized (
    select x.fact_date, x.level, x.connection_id, coalesce(x.campaign_id, '') as campaign_id,
      coalesce(x.ad_group_id, '') as ad_group_id, coalesce(x.ad_id, '') as ad_id,
      x.spend, x.leads, x.clicks, x.impressions
    from jsonb_to_recordset(p_rows) as x(
      fact_date date, level text, connection_id uuid, campaign_id text, ad_group_id text,
      ad_id text, spend numeric, leads numeric, clicks bigint, impressions bigint
    )
  ), totals as (
    select count(*) as rows, count(distinct fact_date) as days,
      coalesce(sum(spend), 0) as spend, coalesce(sum(leads), 0) as leads,
      bool_or(fact_date is null or fact_date not between p_from and p_to) as outside_range,
      bool_or(connection_id <> p_connection_id or level <> p_level or (p_level = 'ad' and ad_id = '')) as outside_scope
    from incoming
  )
  select case
    when t.outside_range then 'ROW_OUTSIDE_RANGE'
    when t.outside_scope then 'ROW_OUTSIDE_SCOPE'
    when (p_summary->>'rows')::integer <> t.rows or (p_summary->>'days')::integer <> t.days
      or abs((p_summary->>'spend')::numeric - t.spend) > 0.00005001
      or abs((p_summary->>'leads')::numeric - t.leads) > 0.00005001
      then 'SYNC_PARTIAL_RESULT'
    -- Compare individual keys, not just counts or sums. A delivered zero or a
    -- revised spend is valid. A missing ad/day or lost measurement is not.
    when exists (
      select 1 from public.ad_daily_facts f
      left join incoming i using (fact_date, campaign_id, ad_group_id, ad_id)
      where f.connection_id = p_connection_id and f.level = p_level and f.fact_date between p_from and p_to
        and (i.fact_date is null or (f.spend is not null and i.spend is null)
          or (f.leads is not null and i.leads is null)
          or (f.impressions is not null and i.impressions is null)
          or (f.clicks is not null and i.clicks is null))
    ) then case when t.rows = 0 then 'SYNC_EMPTY_RESULT' else 'SYNC_PARTIAL_RESULT' end
    -- A file has no ad IDs. Protect its paid daily total on first promotion to
    -- API data. Days absent from the response remain in the file level.
    when p_level = 'ad' and exists (
      select 1 from public.ad_daily_facts f
      join (
        select fact_date, sum(spend) as spend, bool_or(spend is null) as unknown_spend
        from incoming group by fact_date
      ) d using (fact_date)
      where f.connection_id = p_connection_id and f.level = 'account' and f.import_batch_id is not null
        and f.fact_date between p_from and p_to
        and (p_supersede_file is not true or d.unknown_spend
          or (f.spend > 0 and d.spend <= 0) or round(d.spend, 2) < round(f.spend, 2))
    ) then 'SYNC_PARTIAL_RESULT'
  end into v_error from totals t;
  if v_error is not null then
    raise exception '%', v_error;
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
