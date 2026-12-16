do $$ begin
  if exists(select from ads_ops.team_checks) or exists(select from ads_ops.campaign_actions)
    or exists(select from ads_ops.team_rules where rules <> '{"cpl":20,"leads":20,"linkCpc":15,"min":10}')
    then raise exception 'Team data present'; end if;
end $$;
drop function public.mkt_optimize_board(text,text,jsonb);
drop table ads_ops.team_checks, ads_ops.team_rules, ads_ops.campaign_actions;
