-- CRM monthly counts by customer type. Existing totals and overrides stay intact.
-- NULL means the source did not supply a split. Never backfill from a sales ratio.
alter table public.ad_sales_goals
  add column if not exists leads_new_target numeric(18,4) check (leads_new_target >= 0),
  add column if not exists leads_old_target numeric(18,4) check (leads_old_target >= 0),
  add column if not exists deposits_new_target numeric(18,4) check (deposits_new_target >= 0),
  add column if not exists deposits_old_target numeric(18,4) check (deposits_old_target >= 0),
  add column if not exists orders_new_target numeric(18,4) check (orders_new_target >= 0),
  add column if not exists orders_old_target numeric(18,4) check (orders_old_target >= 0);

-- Design = first entry into the design stage (won). Older rows have no split.
alter table public.business_daily_facts
  add column if not exists deposits_new integer check (deposits_new between 0 and deposits),
  -- leads_new and orders_new are NOT NULL in the original schema.
  add column if not exists leads_split_known boolean,
  add column if not exists orders_split_known boolean;
