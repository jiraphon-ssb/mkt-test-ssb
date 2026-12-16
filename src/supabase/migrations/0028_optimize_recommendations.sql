-- Optional explicit mapping for a new page with no promoted posts yet.
-- Never infer a page's brand from the name or from the user's other businesses.
create table ads_ops.page_links (
  page_id text primary key check (page_id ~ '^[0-9]+$'),
  connection_id uuid not null references public.ad_connections on delete cascade,
  brand_id text not null, actor uuid, created_at timestamptz not null default now()
);
create index if not exists ad_creatives_by_story on public.ad_creatives(effective_story_id) where effective_story_id is not null;
create view ads_ops.page_targets as
with inferred as (
  select distinct a.connection_id, c.brand_id, split_part(a.effective_story_id,'_',1) as page_id
  from public.ad_creatives a join public.ad_connections c on c.id=a.connection_id
  where c.status<>'disabled' and c.provider='meta' and a.effective_story_id ~ '^[0-9]+_[0-9]+$'
)
select l.connection_id, l.brand_id, l.page_id from ads_ops.page_links l
join public.ad_connections c on c.id=l.connection_id and c.brand_id=l.brand_id
where c.provider='meta' and c.status<>'disabled'
union all
select i.* from inferred i where not exists(select from ads_ops.page_links l where i.page_id=l.page_id)
  and not exists(select from inferred other where other.page_id=i.page_id and other.connection_id<>i.connection_id);

create table ads_ops.page_scans (
  connection_id uuid not null references public.ad_connections on delete cascade,
  brand_id text not null, page_id text not null, name text, checked_at timestamptz not null,
  state text not null check (state in ('ready','permission','insights','partial','failed')),
  primary key(connection_id, brand_id, page_id)
);
create table ads_ops.page_posts (
  connection_id uuid not null, brand_id text not null, page_id text not null,
  story text not null check(story ~ '^[0-9]+_[0-9]+$' and split_part(story,'_',1)=page_id),
  published timestamptz not null, seen timestamptz not null, caption text, picture text, link text,
  format text not null check(format in ('image','video','carousel','text')),
  eligible boolean, organic bigint check(organic>=0), paid bigint check(paid>=0), sampled timestamptz,
  primary key(connection_id,brand_id,story),
  foreign key(connection_id,brand_id,page_id) references ads_ops.page_scans on delete cascade
);
-- One explicit attribution for the entire confirmed campaign-day. A correction /
-- withdrawal invalidates it without copying or redistributing any revenue.
create table ads_ops.post_sales (
  version uuid primary key references ads_ops.campaign_outcomes,
  story text not null check(story ~ '^[0-9]+_[0-9]+$'),
  actor text not null, created_at timestamptz not null default now()
);
alter table ads_ops.page_links enable row level security;
alter table ads_ops.page_scans enable row level security;
alter table ads_ops.page_posts enable row level security;
alter table ads_ops.post_sales enable row level security;
revoke all on ads_ops.page_targets,ads_ops.page_links,ads_ops.page_scans,ads_ops.page_posts,ads_ops.post_sales
  from public,anon,authenticated;

-- Only the existing team-lead worker can bind a page after checking it against
-- the authenticated owner's Graph page list. A second account cannot take over.
create function public.ads_link_page(p_connection uuid,p_brand text,p_page text,p_owner uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from public.mkt_profile where active and role='team_lead' and auth_user_id=p_owner)
    or not exists(select from public.ad_connections where id=p_connection and brand_id=p_brand
      and status='connected' and provider='meta') or exists(select from ads_ops.page_targets where page_id=p_page)
    then raise exception 'BAD_SCOPE'; end if;
  insert into ads_ops.page_links(page_id,connection_id,brand_id,actor) values(p_page,p_connection,p_brand,p_owner);
end $$;
revoke all on function public.ads_link_page(uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.ads_link_page(uuid,text,text,uuid) to service_role;

create function public.ads_page_targets(p_connection uuid)
returns table(page_id text,brand_id text) language sql stable security definer set search_path='' as $$
  select t.page_id,t.brand_id from ads_ops.page_targets t
    left join ads_ops.page_scans s using(connection_id,brand_id,page_id)
    where t.connection_id=p_connection order by s.checked_at nulls first,t.page_id
$$;
create function public.ads_page_snapshot(p_connection uuid, p_brand text, p_page text, p_name text,
  p_at timestamptz, p_state text, p_posts jsonb)
returns void language plpgsql security definer set search_path='' as $$
begin
  if not exists(select from ads_ops.page_targets where connection_id=p_connection and brand_id=p_brand and page_id=p_page)
    or jsonb_typeof(p_posts)<>'array' or jsonb_array_length(p_posts)>1500 then raise exception 'BAD_SCOPE'; end if;
  insert into ads_ops.page_scans as s values(p_connection,p_brand,p_page,left(p_name,150),p_at,p_state)
    on conflict(connection_id,brand_id,page_id) do update set
      name=coalesce(excluded.name,s.name),checked_at=excluded.checked_at,state=excluded.state
      where s.checked_at<excluded.checked_at;
  if not found or p_state in ('failed','permission') then return; end if;
  insert into ads_ops.page_posts as p
    (connection_id,brand_id,page_id,story,published,seen,caption,picture,link,format,eligible,organic,paid,sampled)
  select p_connection,p_brand,p_page,x.story,x.published,p_at,left(x.caption,500),x.picture,x.link,x.format,x.eligible,
    x.organic,x.paid,case when x.organic is not null then p_at end
  from jsonb_to_recordset(p_posts) x(story text,published timestamptz,caption text,picture text,
    link text,format text,eligible boolean,organic bigint,paid bigint)
  where x.published<=p_at and x.published>=p_at-interval '180 days'
  on conflict(connection_id,brand_id,story) do update set
    seen=p_at,caption=excluded.caption,picture=excluded.picture,link=excluded.link,
    eligible=excluded.eligible,format=excluded.format,
    organic=coalesce(p.organic,excluded.organic),paid=coalesce(p.paid,excluded.paid),
    sampled=coalesce(p.sampled,excluded.sampled);
  delete from ads_ops.page_posts where connection_id=p_connection and brand_id=p_brand
    and page_id=p_page and published<p_at-interval '180 days';
end $$;
revoke all on function public.ads_page_targets(uuid),public.ads_page_snapshot(uuid,text,text,text,timestamptz,text,jsonb)
  from public, anon, authenticated;
grant execute on function public.ads_page_targets(uuid),public.ads_page_snapshot(uuid,text,text,text,timestamptz,text,jsonb)
  to service_role;

-- The page must actually have delivered via this campaign on this day. If the
-- original creative is ambiguous the operator must leave the sale unassigned.
create view ads_ops.story_candidates as
select distinct o.version, p.story, p.caption, p.published
from ads_ops.campaign_outcomes o
join ads_ops.outcome_limits l on l.brand_id=o.brand_id and l.fact_date=o.day and l.source=o.source and l.valid
join public.ad_connections c on c.id=o.connection_id and c.brand_id=o.brand_id and c.provider='meta'
  and c.currency='THB' and c.timezone='Asia/Bangkok' and c.status<>'disabled'
join public.ad_daily_facts f on f.connection_id=o.connection_id and f.campaign_id=o.campaign_id
  and f.fact_date=o.day and f.level='ad' and f.spend>0
join public.ad_creatives a on a.connection_id=f.connection_id and a.campaign_id=f.campaign_id and a.external_ad_id=f.ad_id
join ads_ops.page_posts p on p.story=a.effective_story_id and p.connection_id=c.id and p.brand_id=c.brand_id
join ads_ops.page_targets t on t.connection_id=c.id and t.brand_id=c.brand_id and t.page_id=p.page_id
where o.replaced_at is null and (p.published at time zone 'Asia/Bangkok')::date<=o.day
  and not exists(select from public.ad_creatives b where b.connection_id=a.connection_id
    and b.external_ad_id=a.external_ad_id and b.effective_story_id is distinct from a.effective_story_id);
revoke all on ads_ops.story_candidates from public,anon,authenticated;

create function public.mkt_post_sale(p_version uuid,p_story text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare member public.mkt_profile%rowtype;
begin
  select * into member from public.mkt_profile where auth_user_id=auth.uid() and active;
  if not found or member.role is distinct from 'team_lead' then raise exception 'TEAM_LEAD_REQUIRED' using errcode='42501'; end if;
  if p_story is not null then
    perform 1 from ads_ops.campaign_outcomes where version=p_version and replaced_at is null for update;
    if not found or not exists(select from ads_ops.story_candidates where version=p_version and story=p_story)
      then raise exception 'BAD_ATTRIBUTION'; end if;
    insert into ads_ops.post_sales(version,story,actor) values(p_version,p_story,member.id);
  end if;
  return jsonb_build_object('selected',(select story from ads_ops.post_sales where version=p_version),
    'choices',coalesce((select jsonb_agg(jsonb_build_object('story',story,'caption',caption,'published',published)
      order by published desc) from ads_ops.story_candidates where version=p_version),'[]'));
end $$;

create function public.mkt_optimize_evidence(p_connections uuid[])
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if not exists(select from public.mkt_profile where auth_user_id=auth.uid() and active)
    then raise exception 'MEMBER_REQUIRED' using errcode='42501'; end if;
  return (with scope as (
    select id,brand_id,currency,timezone from public.ad_connections where id=any(p_connections) and status<>'disabled'
  ), pages as (
    select t.connection_id as account,t.brand_id as brand,t.page_id as page,s.name,s.checked_at as checked,s.state
    from ads_ops.page_targets t join scope c on c.id=t.connection_id and c.brand_id=t.brand_id
    left join ads_ops.page_scans s on s.connection_id=t.connection_id and s.brand_id=t.brand_id and s.page_id=t.page_id
  ), posts as (
    select s.account,s.brand,s.page,p.story,p.caption,p.picture,p.link,p.format,p.eligible,p.published,
      p.organic,p.paid,p.sampled,
      exists(select from public.ad_creatives a where a.connection_id=s.account and a.effective_story_id=p.story) as used,
      exists(select from public.ad_creatives a join public.ad_daily_facts f
          on f.connection_id=a.connection_id and f.ad_id=a.external_ad_id and f.level='ad'
        where a.connection_id=s.account and a.effective_story_id=p.story and f.fact_date>=today-7 and f.spend>0) as recent
    from pages s join ads_ops.page_posts p on p.connection_id=s.account and p.brand_id=s.brand
      and p.page_id=s.page and p.seen=s.checked
    where s.state not in ('failed','permission') and p.published>=s.checked-interval '180 days'
  ), sales as (
    select o.connection_id as account,o.brand_id as brand,o.campaign_id as campaign,o.day,
      o.orders,o.gross,o.refunds,o.costs,f.spend,sc.story
    from ads_ops.campaign_outcomes o join scope c on c.id=o.connection_id and c.brand_id=o.brand_id
      and c.currency='THB' and c.timezone='Asia/Bangkok'
    join ads_ops.outcome_limits l on l.brand_id=o.brand_id and l.fact_date=o.day and l.valid and l.source=o.source
    join lateral (select sum(spend) as spend from public.ad_daily_facts where level='ad' and
      connection_id=o.connection_id and campaign_id=o.campaign_id and fact_date=o.day
      having count(*)>0 and count(*)=count(spend)) f on true
    left join ads_ops.post_sales ps on ps.version=o.version
    left join ads_ops.story_candidates sc on sc.version=ps.version and sc.story=ps.story
    where o.replaced_at is null and o.day>=today-200 and o.day<today
  )
  select jsonb_build_object('pages',coalesce((select jsonb_agg(p) from pages p),'[]'),
    'posts',coalesce((select jsonb_agg(p) from posts p),'[]'),
    'sales',coalesce((select jsonb_agg(s) from sales s),'[]'), 'at',now()));
end $$;
revoke all on function public.mkt_optimize_evidence(uuid[]),public.mkt_post_sale(uuid,text) from public,anon;
grant execute on function public.mkt_optimize_evidence(uuid[]),public.mkt_post_sale(uuid,text) to authenticated;
