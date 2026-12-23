-- =====================================================================
-- ShiftPilot · Step 5 · Company settings
-- =====================================================================

-- Checks that a text is a real time zone name, like 'Europe/Tirane'.
-- (Postgres raises an error for unknown zones; we turn that into true/false.)
create or replace function private.is_valid_timezone(tz text)
returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  perform now() at time zone tz;
  return true;
exception when others then
  return false;
end;
$$;

-- Working days: ISO numbers, 1 = Monday ... 7 = Sunday. Default Monday to Friday.
-- onboarded: false until the owner finishes the second setup screen.
alter table public.companies
  add column working_days smallint[] not null default '{1,2,3,4,5}',
  add column onboarded    boolean    not null default false;

alter table public.companies
  add constraint companies_working_days_valid
    check (cardinality(working_days) between 1 and 7
           and working_days <@ '{1,2,3,4,5,6,7}'::smallint[]),
  add constraint companies_country_code_valid
    check (country_code ~ '^[A-Z]{2}$'),
  add constraint companies_timezone_valid
    check (private.is_valid_timezone(timezone));

-- Companies created before this step have already been set up.
update public.companies set onboarded = true;