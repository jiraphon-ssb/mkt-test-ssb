-- Board data stays outside the REST-exposed schema. All writes use the signed-in marketing profile.
create table ads_ops.team_checks (
  period_key text not null, review_key text not null, signature text not null,
  connection_id uuid not null, campaign_id text not null,
  reviewer text not null, reviewed_at timestamptz not null default clock_timestamp(),
  primary key(period_key,review_key)
);
create table ads_ops.team_rules (
  singleton boolean primary key default true check(singleton),
  rules jsonb not null, changed_at timestamptz not null default clock_timestamp()
);
insert into ads_ops.team_rules(rules) values ('{"cpl":20,"leads":20,"linkCpc":15,"min":10}');
create table ads_ops.campaign_actions (
  id uuid primary key default gen_random_uuid(), connection_id uuid not null, campaign_id text not null,
  day date not null, kind text not null check(kind in ('budget','creative','target','delivery','offer')),
  detail text not null check(length(detail) between 1 and 180), actor text not null,
  created_at timestamptz not null default clock_timestamp(), voided_at timestamptz
);
create unique index campaign_actions_once on ads_ops.campaign_actions(connection_id,campaign_id,day,kind,detail) where voided_at is null;
revoke all on ads_ops.team_rules, ads_ops.team_checks, ads_ops.campaign_actions from public, anon, authenticated;

create or replace function public.mkt_optimize_board(p_period text, p_action text default 'read', p_input jsonb default '{}')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  member public.mkt_profile%rowtype;
  today date := (now() at time zone 'Asia/Bangkok')::date;
  conn uuid;
  campaign text := p_input->>'campaign';
  k text := p_input->>'key';
  sig text := p_input->>'signature';
  cfg jsonb := p_input->'rules';
  date_key date;
  changed integer;
begin
  select * into member from public.mkt_profile where auth_user_id=auth.uid() and active;
  if not found then raise exception 'MEMBER_REQUIRED' using errcode='42501'; end if;
  if p_period is null or length(p_period)>100 or p_period !~ '^[0-9:-]+$' or pg_column_size(p_input)>3000 then
    raise exception 'BAD_INPUT'; end if;
  if p_action <> 'read' and member.role = 'viewer' then raise exception 'READ_ONLY' using errcode='42501'; end if;
  if p_action in ('review','undo','log') then
    conn:=(p_input->>'connection')::uuid;
    if not exists (select from public.ad_connections c where c.id=conn and c.status<>'disabled' and (
        exists(select from public.ad_daily_facts f where f.connection_id=conn and f.level='ad' and f.campaign_id=campaign and campaign<>'')
        or exists(select from public.ad_setting_snapshots s where s.connection_id=conn and s.campaign_id=campaign and campaign<>''))) then
      raise exception 'UNKNOWN_CAMPAIGN'; end if;
  end if;
  if p_action='rules' then
    if member.role<>'team_lead' then raise exception 'TEAM_LEAD_REQUIRED' using errcode='42501'; end if;
    if jsonb_typeof(cfg) is distinct from 'object' or not (cfg ?& array['min','cpl','leads','linkCpc'])
      or cfg - array['min','cpl','leads','linkCpc'] <> '{}'::jsonb
      or exists(select from jsonb_each(cfg) j where jsonb_typeof(j.value)<>'number' or j.value::text !~ '^[0-9]{1,3}$')
      or (cfg->>'min')::int not between 1 and 100 or (cfg->>'leads')::int>100
      or greatest((cfg->>'cpl')::int,(cfg->>'linkCpc')::int)>500
      or greatest((cfg->>'cpl')::int,(cfg->>'linkCpc')::int,(cfg->>'leads')::int)=0 then raise exception 'INVALID_RULES'; end if;
    update ads_ops.team_rules set rules=cfg,changed_at=clock_timestamp() where changed_at=(p_input->>'version')::timestamptz;
    if not found then raise exception 'BOARD_CHANGED'; end if;
  elsif p_action in ('review','undo') then
    if coalesce(k,'') !~ '^[a-f0-9]{64}$' or coalesce(sig,'') !~ '^[a-f0-9]{64}$' then raise exception 'BAD_KEY'; end if;
    if p_action='review' then
      insert into ads_ops.team_checks as tc(period_key,review_key,signature,connection_id,campaign_id,reviewer)
        values(p_period,k,sig,conn,campaign,member.id)
        on conflict(period_key,review_key) do update set signature=excluded.signature,reviewer=excluded.reviewer,reviewed_at=clock_timestamp()
        where tc.reviewed_at=(p_input->>'version')::timestamptz and tc.connection_id=conn and tc.campaign_id=campaign;
    else
      delete from ads_ops.team_checks where period_key=p_period and review_key=k and signature=sig
        and reviewed_at=(p_input->>'version')::timestamptz and connection_id=conn and campaign_id=campaign
        and (reviewer=member.id or member.role='team_lead');
    end if;
    get diagnostics changed = row_count;
    if changed=0 then raise exception 'BOARD_CHANGED'; end if;
  elsif p_action='log' then
    date_key:=(p_input->>'day')::date;
    if date_key not between today-90 and today then raise exception 'BAD_DAY'; end if;
    insert into ads_ops.campaign_actions(connection_id,campaign_id,day,kind,detail,actor)
      values(conn,campaign,date_key,p_input->>'kind',btrim(p_input->>'detail'),member.id);
  elsif p_action='void' then
    update ads_ops.campaign_actions set voided_at=clock_timestamp()
      where id=(p_input->>'id')::uuid and voided_at is null and (actor=member.id or member.role='team_lead');
    if not found then raise exception 'BOARD_CHANGED'; end if;
  elsif p_action is distinct from 'read' then raise exception 'INVALID_ACTION'; end if;
  return jsonb_build_object('lead',member.role='team_lead','canWrite',member.role<>'viewer','rules',(select rules from ads_ops.team_rules),
    'version',(select changed_at from ads_ops.team_rules),
    'checks',coalesce((select jsonb_agg(jsonb_build_object('key',tc.review_key,'signature',tc.signature,
       'at',tc.reviewed_at,'name',p.display_name,'canUndo',tc.reviewer=member.id or member.role='team_lead'))
       from ads_ops.team_checks tc left join public.mkt_profile p on p.id=tc.reviewer where tc.period_key=p_period),'[]'),
    'actions',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'account',a.connection_id,'campaign',a.campaign_id,
       'day',a.day,'at',a.created_at,'kind',a.kind,'detail',a.detail,'name',p.display_name,'canUndo',a.actor=member.id or member.role='team_lead') order by a.day desc,a.created_at desc)
       from ads_ops.campaign_actions a left join public.mkt_profile p on p.id=a.actor where a.voided_at is null and a.day>=today-200),'[]'));
end $$;
revoke all on function public.mkt_optimize_board(text,text,jsonb) from public, anon;
grant execute on function public.mkt_optimize_board(text,text,jsonb) to authenticated;
