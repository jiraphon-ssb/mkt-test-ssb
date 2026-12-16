-- Only a server fetch can attest the result event. Keep old rows in the same transaction.
create schema if not exists ads_ops;
create table if not exists ads_ops.history_originals (
  connection_id uuid not null,
  fact_date date not null,
  saved_at timestamptz not null default now(),
  rows_before jsonb not null,
  repair_run uuid not null,
  primary key (connection_id, fact_date)
);
revoke all on ads_ops.history_originals from public, anon, authenticated;

-- Each day has its own transaction and run timestamp, just like regular ads-sync.
create or replace function public.mkt_repair_ad_day(
 p_connection uuid, p_day date, p_rows jsonb, p_event text, p_apply boolean
) returns text language plpgsql security definer set search_path = '' as $$
declare
  link public.ad_connections%rowtype;
  originals jsonb;
  old_cost numeric;
  new_cost numeric;
  new_results numeric;
  job uuid;
  summary_json jsonb;
begin
  select * into strict link from public.ad_connections where id=p_connection for update;
  if link.provider not in ('meta','google') or link.status <> 'connected'
     or p_day is null or p_day < date '2026-11-01' or p_day > date '2026-12-15'
     or p_day >= (now() at time zone 'Asia/Bangkok')::date
     or jsonb_typeof(p_rows) is distinct from 'array' then raise exception 'INVALID_REPAIR_SCOPE'; end if;
  if exists (select 1 from public.ad_sync_runs where connection_id=p_connection and status in ('queued','running')) then
    return 'busy';
  end if;
  if exists (select 1 from ads_ops.history_originals where connection_id=p_connection and fact_date=p_day) then return 'saved'; end if;
  if link.provider='meta' then
    if p_event is null or p_event not in ('messaging_conversation_started_7d','lead','onsite_conversion.lead_grouped')
      or p_event <> coalesce(nullif(link.config->>'leadEvent',''),'messaging_conversation_started_7d') then return 'event_conflict'; end if;
    if exists (select 1 from public.ad_daily_facts f join public.ad_sync_runs r
        on r.connection_id=f.connection_id and r.finished_at=f.source_updated_at and r.status='success'
        where f.connection_id=p_connection and f.fact_date=p_day and f.level='ad'
        and nullif(r.summary->>'leadEvent','') is not null) then return 'verified'; end if;
  elsif exists (select 1 from public.ad_daily_facts where connection_id=p_connection and fact_date=p_day and level='ad') then
    return 'verified';
  end if;
  select jsonb_agg(to_jsonb(f)),case when count(f.spend)=count(*) then sum(f.spend) end into originals,old_cost
    from public.ad_daily_facts f where f.connection_id=p_connection and f.fact_date=p_day
      and ((link.provider='meta' and f.level='ad') or (link.provider='google' and f.level='account' and f.import_batch_id is not null));
  if originals is null then return 'outside'; end if;
  if jsonb_array_length(p_rows)=0 then return 'empty'; end if;
  if exists (select from jsonb_to_recordset(p_rows) x(fact_date date,ad_id text, campaign_id text,spend numeric, leads numeric)
    where x.fact_date is distinct from p_day or nullif(x.ad_id,'') is null or nullif(x.campaign_id,'') is null
      or x.spend is null or x.spend<0 or x.leads is null or x.leads<0) then return 'incomplete'; end if;
  select sum(x.spend), sum(x.leads) into new_cost,new_results from jsonb_to_recordset(p_rows) x(spend numeric,leads numeric);
  if old_cost is null or round(old_cost,2) <> round(new_cost,2) then return 'cost_conflict'; end if;
  if link.provider='meta' and exists (
    select 1 from public.ad_daily_facts f where f.connection_id=p_connection and f.fact_date=p_day and f.level='ad'
      and not exists (select from jsonb_to_recordset(p_rows) x(ad_id text,ad_group_id text,campaign_id text,spend numeric)
        where f.ad_id=x.ad_id and f.campaign_id=x.campaign_id and f.ad_group_id=coalesce(x.ad_group_id,'')
          and round(x.spend,2)=round(f.spend,2))) then return 'key_conflict'; end if;
  if p_apply is not true then return 'ready'; end if;
  insert into public.ad_sync_runs(connection_id,mode,range_from,range_to,status,rows_read)
    values (p_connection,'backfill',p_day,p_day,'running',jsonb_array_length(p_rows)) returning id into job;
  insert into ads_ops.history_originals(connection_id,fact_date,rows_before,repair_run)
    values(p_connection,p_day,originals,job);
  summary_json := jsonb_build_object('rows',jsonb_array_length(p_rows),'days',1,'spend',new_cost,
    'leads',new_results,'leadEvent',p_event,'historyRepair',true,'from',p_day,'to',p_day);
  perform public.ads_replace_daily_facts(job,p_connection,'ad',p_day,p_day,p_rows,summary_json,link.provider='google');
  -- A backfill does not establish that the latest day was refreshed.
  update public.ad_connections set last_success_at=link.last_success_at, last_error_at=link.last_error_at,
    last_error_code=link.last_error_code, status=link.status where id=p_connection;
  return 'repaired';
end $$;
revoke all on function public.mkt_repair_ad_day(uuid,date,jsonb,text,boolean) from public, anon, authenticated;
grant execute on function public.mkt_repair_ad_day(uuid,date,jsonb,text,boolean) to service_role;
