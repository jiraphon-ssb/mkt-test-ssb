-- The sales bridge exposes brand totals. Only a confirmed, referenced allocation
-- may contribute to campaign earnings. Keep revisions and withdrawals for audit.
create table ads_ops.campaign_outcomes (
  version uuid primary key default gen_random_uuid(),
  connection_id uuid not null, campaign_id text not null, brand_id text not null,
  day date not null, source text not null check(source in ('crm','tmk')),
  reference text not null check(reference ~ '^[A-Za-z0-9][A-Za-z0-9_./-]{2,63}$'),
  orders integer not null check(orders>=0), gross numeric(16,2) not null check(gross>=0),
  refunds numeric(16,2) not null check(refunds between 0 and gross),
  costs numeric(16,2) not null check(costs>=0),
  qualified integer check(qualified>=0),
  new_orders integer check(new_orders between 0 and orders),
  new_gross numeric(16,2) check(new_gross between 0 and gross),
  actor text not null, created_at timestamptz not null default now(),
  replaced_at timestamptz, replaced_by text,
  check(orders>0 or gross=0),
  check((new_orders is null)=(new_gross is null)),
  check(new_orders<>0 or new_gross=0),
  check(new_orders<>orders or new_gross=gross)
);
create unique index outcome_campaign_day on ads_ops.campaign_outcomes(connection_id,campaign_id,day) where replaced_at is null;
create unique index outcome_reference on ads_ops.campaign_outcomes(brand_id,day,lower(reference)) where replaced_at is null;
revoke all on ads_ops.campaign_outcomes from public, anon, authenticated;

-- Re-check all channels for the brand/day on each read, including after CRM corrections.
create view ads_ops.outcome_limits as
with sales as (
  select brand_id, fact_date, min(source) as source, max(orders) as orders, max(gross_revenue) as gross,
    max(orders_new) as new_orders, max(revenue_new) as new_gross, max(qualified_leads) as qualified,
    bool_and(orders_split_known is true and orders_new is not null and revenue_new is not null) as split
  from public.business_daily_facts where source in ('crm','tmk')
  group by brand_id, fact_date having count(*)=1 and count(orders)=1 and count(gross_revenue)=1
), allocated as (
  select brand_id, day, min(source) as source, max(source) as other_source, sum(orders) as orders,
    sum(gross) as gross, sum(new_orders) as new_orders, sum(new_gross) as new_gross,
    bool_and(new_orders is not null) as split, bool_or(new_orders is not null) as any_split,
    sum(qualified) as qualified
  from ads_ops.campaign_outcomes where replaced_at is null group by brand_id, day
)
select s.brand_id,s.fact_date,s.source,s.split, (s.source='crm' and s.qualified is not null) as quality,
  a.day is null or (a.source=s.source and a.other_source=s.source and a.orders<=s.orders and a.gross<=s.gross
    and (a.qualified is null or (s.source='crm' and a.qualified<=s.qualified))
    and ((not s.split and not a.any_split) or (s.split and a.split and a.new_orders<=s.new_orders
      and a.new_gross<=s.new_gross and a.orders-a.new_orders<=s.orders-s.new_orders
      and a.gross-a.new_gross<=s.gross-s.new_gross))) as valid
from sales s left join allocated a on s.brand_id=a.brand_id and s.fact_date=a.day;
revoke all on ads_ops.outcome_limits from public, anon, authenticated;

create or replace function public.mkt_campaign_outcomes(
  p_connection uuid, p_campaign text, p_from date, p_to date, p_input jsonb default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  member public.mkt_profile%rowtype;
  brand text;
  d date;
  lim ads_ops.outcome_limits%rowtype;
  prior uuid;
  today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  select * into member from public.mkt_profile where auth_user_id=auth.uid() and active;
  if not found then raise exception 'MEMBER_REQUIRED' using errcode='42501'; end if;
  select brand_id into brand from public.ad_connections where id=p_connection and status<>'disabled'
    and currency='THB' and timezone='Asia/Bangkok';
  if brand is null or coalesce(p_campaign,'')='' or p_from is null or p_to is null
    or p_from>p_to or p_to-p_from>=90 or p_to>=today or p_from<today-200 then raise exception 'BAD_SCOPE'; end if;
  if p_input is not null then
    if member.role<>'team_lead' then raise exception 'TEAM_LEAD_REQUIRED' using errcode='42501'; end if;
    d:=(p_input->>'day')::date;
    if d is null or d not between p_from and p_to or pg_column_size(p_input)>2000 then raise exception 'BAD_INPUT'; end if;
    perform pg_advisory_xact_lock(hashtextextended(brand || ':' || d::text,0));
    select version into prior from ads_ops.campaign_outcomes where connection_id=p_connection
      and campaign_id=p_campaign and day=d and replaced_at is null for update;
    if prior is distinct from (p_input->>'version')::uuid then raise exception 'OUTCOME_CHANGED'; end if;
    if prior is not null then
      update ads_ops.campaign_outcomes set replaced_at=now(),replaced_by=member.id where version=prior;
    end if;
    if p_input->>'action'='withdraw' then
      if prior is null then raise exception 'OUTCOME_CHANGED'; end if;
    elsif p_input->>'action'='confirm' then
      perform 1 from public.business_daily_facts where brand_id=brand and fact_date=d and source in ('crm','tmk') for share;
      select * into lim from ads_ops.outcome_limits where brand_id=brand and fact_date=d;
      if not found or not exists (select from public.ad_daily_facts where connection_id=p_connection and
          campaign_id=p_campaign and fact_date=d and level='ad' having count(*)>0 and count(spend)=count(*))
        then raise exception 'SOURCE_MISSING'; end if;
      if not (p_input ?& array['orders','gross','costs','refunds','reference'])
        or (p_input ? 'new_orders')<>lim.split or (p_input ? 'new_gross')<>lim.split or (p_input ? 'qualified')<>lim.quality
        or p_input - array['day','action','version','orders','gross','costs','refunds','new_orders','new_gross','qualified','reference'] <> '{}'::jsonb
        or exists(select from jsonb_each(p_input - array['day','version','reference','action']) j
          where jsonb_typeof(j.value)<>'number' or j.value::text !~ '^[0-9]{1,12}([.][0-9]{1,2})?$') then
        raise exception 'BAD_INPUT';
      end if;
      insert into ads_ops.campaign_outcomes(connection_id,campaign_id,brand_id,day,source,reference,orders,
        gross,refunds,costs,qualified,new_orders,new_gross,actor)
      values(p_connection,p_campaign,brand,d,lim.source,btrim(p_input->>'reference'),(p_input->>'orders')::int,
        (p_input->>'gross')::numeric,(p_input->>'refunds')::numeric,(p_input->>'costs')::numeric,
        (p_input->>'qualified')::int,(p_input->>'new_orders')::int,(p_input->>'new_gross')::numeric,member.id);
      if not exists(select from ads_ops.outcome_limits where brand_id=brand and fact_date=d and valid)
        then raise exception 'OVER_SOURCE_TOTAL'; end if;
    else raise exception 'BAD_INPUT'; end if;
  end if;
  return (with daily as (
    select fact_date, case when count(spend)=count(*) then sum(spend) end as spend
    from public.ad_daily_facts where level='ad' and connection_id=p_connection and campaign_id=p_campaign
      and fact_date between p_from and p_to group by fact_date
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'day',f.fact_date,'spend',f.spend,'source',l.source,'valid',l.valid,'split',l.split,'quality',l.quality,
    'record',case when a.version is not null then jsonb_build_object('version',a.version,'reference',a.reference,
      'orders',a.orders,'gross',a.gross,'costs',a.costs,'refunds',a.refunds,'qualified',a.qualified,
      'new_orders',a.new_orders,'new_gross',a.new_gross,'by',p.display_name) end) order by f.fact_date desc),'[]')
  from daily f left join ads_ops.outcome_limits l on l.brand_id=brand and l.fact_date=f.fact_date
    left join ads_ops.campaign_outcomes a on a.connection_id=p_connection and a.campaign_id=p_campaign
      and a.brand_id=brand and a.day=f.fact_date and a.replaced_at is null
    left join public.mkt_profile p on p.id=a.actor);
end $$;
revoke all on function public.mkt_campaign_outcomes(uuid,text,date,date,jsonb) from public, anon;
grant execute on function public.mkt_campaign_outcomes(uuid,text,date,date,jsonb) to authenticated;
