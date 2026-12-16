do $$ begin
  if exists(select from ads_ops.campaign_outcomes) then raise exception 'Outcome history present'; end if;
end $$;
drop function public.mkt_campaign_outcomes(uuid,text,date,date,jsonb);
drop view ads_ops.outcome_limits;
drop table ads_ops.campaign_outcomes;
