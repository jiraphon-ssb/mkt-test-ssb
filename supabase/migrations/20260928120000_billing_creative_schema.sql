-- Bootstrap dependencies from legacy migrations 0011–0014 before the
-- 20260929100000 billing index. Existing tables and their data are retained.
-- 0011_ad_billing
create table if not exists ad_account_snapshots (
  external_account_id text primary key,
  account_name text not null default '',
  currency text not null default 'THB',
  account_status int,
  amount_spent_cents bigint,
  balance_cents bigint,
  fetched_at timestamptz not null default now()
);

create table if not exists ad_billing_reviews (
  id uuid primary key default gen_random_uuid(),
  month date not null,
  external_account_id text not null,
  verdict text not null check (verdict in ('match','noted')),
  statement_amount numeric,
  note text not null default '',
  reviewer text not null,
  created_at timestamptz not null default now()
);
create index if not exists ad_billing_reviews_month_idx on ad_billing_reviews(month, external_account_id, created_at desc);

create table if not exists ad_billing_charges (
  id uuid primary key default gen_random_uuid(),
  source text not null default 'email',
  charge_date date,
  amount numeric,
  external_account_id text,
  reference text,
  raw jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table ad_account_snapshots enable row level security;
alter table ad_billing_reviews enable row level security;
alter table ad_billing_charges enable row level security;

drop policy if exists snap_read on ad_account_snapshots;
create policy snap_read on ad_account_snapshots for select to authenticated using (mkt_is_team_lead());
drop policy if exists reviews_read on ad_billing_reviews;
create policy reviews_read on ad_billing_reviews for select to authenticated using (mkt_is_team_lead());
drop policy if exists charges_read on ad_billing_charges;
create policy charges_read on ad_billing_charges for select to authenticated using (mkt_is_team_lead());

revoke update, delete on ad_billing_reviews from anon, authenticated;

create or replace function mkt_billing_review_add(p_entry jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_reviewer text;
begin
  if not mkt_is_team_lead() then
    raise exception 'FORBIDDEN';
  end if;
  select coalesce(nullif(display_name, ''), auth.uid()::text) into v_reviewer
    from mkt_profile where auth_user_id = auth.uid();
  insert into ad_billing_reviews (month, external_account_id, verdict, statement_amount, note, reviewer)
  values (
    (p_entry->>'month')::date,
    p_entry->>'external_account_id',
    p_entry->>'verdict',
    nullif(p_entry->>'statement_amount','')::numeric,
    coalesce(p_entry->>'note',''),
    coalesce(v_reviewer, 'team_lead')
  )
  returning id into v_id;
  return v_id;
end $$;

-- 0012_account_month_spend
alter table ad_account_snapshots
  add column if not exists month_spend jsonb not null default '{}'::jsonb;

do $$ begin
  alter table ad_account_snapshots
    add constraint ad_account_snapshots_month_spend_shape
    check (jsonb_typeof(month_spend) = 'object' and pg_column_size(month_spend) < 20000);
exception when duplicate_object then null; end $$;

-- 0013_billing_grants
revoke insert, update, delete, truncate on public.ad_account_snapshots from anon, authenticated;
revoke insert, update, delete, truncate on public.ad_billing_reviews   from anon, authenticated;
revoke insert, update, delete, truncate on public.ad_billing_charges   from anon, authenticated;

-- 0014_ad_creative_status
alter table public.ad_creatives add column if not exists effective_status text;

do $$ begin
  alter table public.ad_creatives add constraint ad_creatives_effective_status_shape
    check (effective_status is null or effective_status ~ '^[A-Z_]{1,40}$');
exception when duplicate_object then null; end $$;

grant select on public.ad_account_snapshots, public.ad_billing_reviews, public.ad_billing_charges to authenticated;
grant select, insert, update, delete on public.ad_account_snapshots, public.ad_billing_reviews, public.ad_billing_charges to service_role;
revoke execute on function public.mkt_billing_review_add(jsonb) from public, anon;
grant execute on function public.mkt_billing_review_add(jsonb) to authenticated;
