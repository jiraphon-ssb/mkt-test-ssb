do $$ begin
  if exists(select from ads_ops.history_originals) then raise exception 'Original ad history present'; end if;
end $$;
drop function public.mkt_repair_ad_day(uuid,date,jsonb,text,boolean);
drop table ads_ops.history_originals;
