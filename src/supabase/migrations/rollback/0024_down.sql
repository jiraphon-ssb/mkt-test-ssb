-- Restore the previous readers and writer first. Only remove empty columns.
do $$
begin
  if exists (select 1 from public.ad_sales_goals
             where coalesce(leads_new_target, leads_old_target, deposits_new_target,
                            deposits_old_target, orders_new_target, orders_old_target) is not null)
     or exists (select 1 from public.business_daily_facts where deposits_new is not null
                or leads_split_known is not null or orders_split_known is not null) then
    raise exception 'Customer split data present. Keep the nullable columns.';
  end if;
  alter table public.ad_sales_goals
    drop column leads_new_target, drop column leads_old_target,
    drop column deposits_new_target, drop column deposits_old_target,
    drop column orders_new_target, drop column orders_old_target;
  alter table public.business_daily_facts
    drop column deposits_new, drop column leads_split_known, drop column orders_split_known;
end $$;
