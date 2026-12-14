-- Save only the ads configuration. An edit based on an older snapshot must
-- not overwrite a newer save by a different team lead.
create or replace function public.mkt_save_ads_control(p_control jsonb, p_expected jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  saved jsonb;
begin
  if not exists (
    select 1 from public.mkt_profile p
    where p.auth_user_id = (select auth.uid()) and p.active and p.role = 'team_lead'
  ) then
    raise exception 'TEAM_LEAD_REQUIRED' using errcode = '42501';
  end if;
  if jsonb_typeof(p_control) is distinct from 'object' or pg_column_size(p_control) >= 200000 then
    raise exception 'ADS_CONTROL_INVALID' using errcode = '22023';
  end if;
  update public.mkt_settings set ads_control = p_control
    where id = 1 and (ads_control = p_expected or ads_control = p_control)
    returning ads_control into saved;
  if not found then
    raise exception 'ADS_CONTROL_CONFLICT' using errcode = 'P0001';
  end if;
  return saved;
end $$;

revoke execute on function public.mkt_save_ads_control(jsonb,jsonb) from public, anon;
grant execute on function public.mkt_save_ads_control(jsonb,jsonb) to authenticated;
