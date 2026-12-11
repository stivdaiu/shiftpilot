-- =====================================================================
-- ShiftPilot · Step 15 · Leave types screen
-- =====================================================================
-- Owner/HR can add, rename, reorder, hide and show leave types (RLS from 0004).
-- Types are never deleted: old requests point to them. Hiding one removes it from
-- the request form but keeps the history. This migration adds the guard rails.

-- 1. Only these columns can be changed from the app (never id, company_id, created_at).
revoke insert, update on public.leave_types from authenticated;
grant insert (company_id, name, uses_balance, ai_decides, is_active, sort_order) on public.leave_types to authenticated;
grant update (name, uses_balance, ai_decides, is_active, sort_order) on public.leave_types to authenticated;

-- 2. "Annual leave" and "annual leave" are the same name.
create unique index if not exists leave_types_company_name_ci on public.leave_types (company_id, lower(name));

-- 3. Rules checked on every change.
create or replace function private.check_leave_type()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));

  if tg_op = 'INSERT' and (select count(*) from public.leave_types where company_id = new.company_id) >= 20 then
    raise exception 'A company can have at most 20 leave types.' using errcode = 'P0001';
  end if;

  -- Hiding the last visible type would leave nobody able to ask for time off.
  if tg_op = 'UPDATE' and old.is_active and not new.is_active and not exists (
    select 1 from public.leave_types
    where company_id = new.company_id and is_active and id <> new.id
  ) then
    raise exception 'Keep at least one leave type visible.' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists leave_types_check on public.leave_types;
create trigger leave_types_check
  before insert or update on public.leave_types
  for each row execute function private.check_leave_type();