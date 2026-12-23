-- =====================================================================
-- ShiftPilot · My account: people can edit their own name and phone
-- =====================================================================
-- Only owner/HR may update employee rows directly (RLS from Step 2).
-- This function lets anyone change JUST their own name and phone, nothing else
-- (not their role, team, hours or holiday days).

create or replace function public.update_my_profile(new_name text, new_phone text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  clean_name  text := trim(new_name);
  clean_phone text := nullif(trim(new_phone), '');
begin
  if clean_name is null or char_length(clean_name) < 2 or char_length(clean_name) > 100 then
    raise exception 'Enter your full name (2–100 characters)' using errcode = 'P0001';
  end if;
  if clean_phone is not null and clean_phone !~ '^\+?[0-9 ()\-]{6,20}$' then
    raise exception 'Enter a valid phone number, e.g. +355 69 123 4567' using errcode = 'P0001';
  end if;

  update public.employees
  set full_name = clean_name, phone = clean_phone
  where user_id = (select auth.uid()) and status = 'active';

  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.update_my_profile(text, text) from public, anon;
grant  execute on function public.update_my_profile(text, text) to authenticated;