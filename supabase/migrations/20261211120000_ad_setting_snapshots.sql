-- 0021 — ad_setting_snapshots: ประวัติการตั้งค่าแคมเปญ/ชุดโฆษณา/แอด (ads-sync เขียน · เว็บอ่านอย่างเดียว)
-- rollback: src/supabase/migrations/rollback/0021_down.sql
-- The worker submits a complete read for one connection. Keep a version when
-- something changes and retain the last successful sighting for unchanged rows.
begin;
create table public.ad_setting_snapshots (
  id bigint generated always as identity primary key,
  connection_id uuid not null references public.ad_connections(id) on delete cascade,
  level text not null check (level in ('campaign', 'adset', 'ad')),
  object_id text not null check (object_id <> ''),
  object_name text,
  campaign_id text not null check (campaign_id <> ''),
  ad_group_id text not null default '',
  settings jsonb not null check (jsonb_typeof(settings) = 'object'),
  observed_at timestamptz not null,
  last_seen_at timestamptz not null check (last_seen_at >= observed_at),
  unique (connection_id, level, object_id, observed_at),
  check (level <> 'campaign' or (campaign_id = object_id and ad_group_id = '')),
  check (level <> 'adset' or ad_group_id = object_id)
);
create index ad_settings_seen on public.ad_setting_snapshots(last_seen_at,id);
alter table public.ad_setting_snapshots enable row level security;
revoke all on public.ad_setting_snapshots from public, anon, authenticated;
grant select on public.ad_setting_snapshots to authenticated;
grant select, insert, update on public.ad_setting_snapshots to service_role;
grant usage on sequence public.ad_setting_snapshots_id_seq to service_role;
create policy ad_settings_read on public.ad_setting_snapshots for select to authenticated
  using (exists (select 1 from public.mkt_profile p where p.auth_user_id = (select auth.uid()) and p.active)
    and exists (select 1 from public.ad_connections c where c.id = connection_id));

create function public.record_ad_settings(p_connection_id uuid, p_observed_at timestamptz, p_rows jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare written integer;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or p_observed_at is null then
    raise exception 'Invalid settings batch';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_connection_id::text, 1));
  with incoming as (
    select r.*, p_connection_id as connection_id
    from jsonb_to_recordset(p_rows) as r(level text,object_id text,object_name text,campaign_id text,ad_group_id text,settings jsonb)
  ), versions as (
    select i.*, last.id as prev_id,
      (last.object_name,last.campaign_id,last.ad_group_id,last.settings - 'budget_remaining')
        is distinct from (i.object_name,i.campaign_id,i.ad_group_id,i.settings - 'budget_remaining') as changed
    from incoming i left join lateral (
      select s.* from public.ad_setting_snapshots s
      where s.connection_id=i.connection_id and s.level=i.level and s.object_id=i.object_id
      order by s.observed_at desc limit 1
    ) last on true
    where last.last_seen_at is null or last.last_seen_at < p_observed_at
  ), refreshed as (
    -- The remaining balance is a live counter, not a new settings version.
    update public.ad_setting_snapshots as s set last_seen_at=p_observed_at, settings=v.settings
    from versions v where s.id=v.prev_id and not v.changed
  )
  insert into public.ad_setting_snapshots
    (connection_id,level,object_id,object_name,campaign_id,ad_group_id,settings,observed_at,last_seen_at)
  select connection_id,level,object_id,object_name,campaign_id,ad_group_id,settings,p_observed_at,p_observed_at
  from versions where changed or prev_id is null;
  get diagnostics written = row_count;
  return written;
end;
$$;
revoke all on function public.record_ad_settings(uuid,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.record_ad_settings(uuid,timestamptz,jsonb) to service_role;
commit;
