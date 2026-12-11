-- =====================================================================
-- ShiftPilot · Step 15b · The owner's days off + the team overview
-- =====================================================================
-- 1. The owner doesn't ask anyone for time off. They MARK days off: no approval,
--    no holiday balance. It shows on the team calendar for EVERYONE, so people know
--    who decides that day. (HR and managers still ask, like every employee.)
-- 2. team_balances(): days left for each person, for the "Team" tab
--    (owner/HR: everyone; manager: their team).

-- ---------- 1. A hidden, built-in leave type for the owner's days off ----------
alter table public.leave_types add column if not exists is_system boolean not null default false;
-- (is_system is not in the column grants from 0014, so nobody can set or change it from the app)

create or replace function private.check_leave_type()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));

  -- The built-in type can't be renamed, shown in the request form, or changed.
  if tg_op = 'UPDATE' and old.is_system and (
       new.name <> old.name or new.is_active or new.uses_balance or new.ai_decides) then
    raise exception 'This type is built into ShiftPilot and can’t be changed.' using errcode = 'P0001';
  end if;

  if tg_op = 'INSERT' and not new.is_system and (
       select count(*) from public.leave_types where company_id = new.company_id and not is_system) >= 20 then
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

-- ---------- 2. The owner can't send a normal request (it would wait for HR) ----------
create or replace function private.block_owner_requests()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status = 'pending'
     and (select role from public.employees where id = new.employee_id) = 'owner' then
    raise exception 'As the owner, you don’t need to ask. Mark your days off on the Time off page.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists leave_requests_block_owner on public.leave_requests;
create trigger leave_requests_block_owner
  before insert on public.leave_requests
  for each row execute function private.block_owner_requests();

-- ---------- 3. mark_days_off: the owner's days off, approved right away ----------
create or replace function public.mark_days_off(from_day date, to_day date, day_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me      public.employees;
  today   date;
  n_days  int;
  type_id uuid;
  new_id  uuid;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null or me.role <> 'owner' then
    raise exception 'Only the owner can mark days off. Ask for time off instead.' using errcode = 'P0001';
  end if;

  today := private.company_today(me.company_id);
  if from_day is null or to_day is null or to_day < from_day then
    raise exception 'Choose a first and a last day.' using errcode = 'P0001';
  end if;
  if from_day < today then raise exception 'Pick today or a later day.' using errcode = 'P0001'; end if;
  if extract(year from from_day) <> extract(year from to_day) then
    raise exception 'Mark the days of each year separately (one up to 31 December, one from 1 January).' using errcode = 'P0001';
  end if;
  if to_day - from_day > 62 then raise exception 'Mark at most 2 months at a time.' using errcode = 'P0001'; end if;

  n_days := private.working_days(me.company_id, from_day, to_day);
  if n_days = 0 then raise exception 'There are no working days in these dates.' using errcode = 'P0001'; end if;

  if exists (
    select 1 from public.leave_requests r
    where r.employee_id = me.id and r.status in ('pending', 'approved')
      and r.start_date <= to_day and r.end_date >= from_day
  ) then
    raise exception 'You already have days off in these dates.' using errcode = 'P0001';
  end if;

  -- The built-in type, created the first time it's needed.
  select id into type_id from public.leave_types where company_id = me.company_id and is_system;
  if type_id is null then
    insert into public.leave_types (company_id, name, uses_balance, ai_decides, is_active, sort_order, is_system)
    values (me.company_id, 'Owner’s day off', false, false, false, 999, true)
    returning id into type_id;
  end if;

  insert into public.leave_requests
    (company_id, employee_id, leave_type_id, start_date, end_date, days, note, status, decided_by, decided_at)
  values
    (me.company_id, me.id, type_id, from_day, to_day, n_days, nullif(left(btrim(day_note), 500), ''),
     'approved', me.id, now())
  returning id into new_id;
  return new_id;
end;
$$;

revoke execute on function public.mark_days_off(date, date, text) from public, anon;
grant  execute on function public.mark_days_off(date, date, text) to authenticated;

-- ---------- 4. Team calendar: everyone also sees the owner's days off ----------
create or replace function public.team_calendar(from_day date, to_day date)
returns table (
  employee_id uuid,
  full_name   text,
  team_name   text,
  request_id  uuid,
  start_date  date,
  end_date    date,
  status      public.leave_status,
  leave_type  text          -- null when you may not see the type
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if to_day < from_day or to_day - from_day > 62 then
    raise exception 'Choose a range of up to 2 months' using errcode = 'P0001';
  end if;

  return query
  with people as (
    select e.id, e.full_name, t.name as team_name,
           private.can_see_employee(e.id) as full_detail
    from public.employees e
    left join public.teams t on t.id = e.team_id
    where e.company_id = me.company_id
      and e.status = 'active'
      and (
        me.role in ('owner', 'hr')
        or e.id = me.id
        or (me.team_id is not null and e.team_id = me.team_id)
        or e.role = 'owner'                       -- everyone sees when the owner is away
      )
  ),
  leave as (
    select r.id, r.employee_id, r.start_date, r.end_date, r.status, lt.name as type_name
    from public.leave_requests r
    join public.leave_types lt on lt.id = r.leave_type_id
    where r.company_id = me.company_id
      and r.status in ('approved', 'pending')
      and r.start_date <= to_day and r.end_date >= from_day
  )
  select p.id, p.full_name, p.team_name,
         l.id, l.start_date, l.end_date, l.status,
         case when p.full_detail then l.type_name end
  from people p
  left join leave l
    on l.employee_id = p.id
   and (p.full_detail or l.status = 'approved')
  order by p.team_name nulls last, p.full_name, l.start_date;
end;
$$;

-- ---------- 5. Days left for each person (the "Team" tab) ----------
create or replace function public.team_balances(for_year int default null)
returns table (employee_id uuid, full_name text, team_name text, entitlement int, used int, pending int, remaining int)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null or me.role = 'employee' then raise exception 'Not allowed' using errcode = '42501'; end if;

  return query
  select e.id, e.full_name, t.name, b.entitlement, b.used, b.pending, b.remaining
  from public.employees e
  left join public.teams t on t.id = e.team_id
  cross join lateral public.leave_balance(e.id, for_year) b
  where e.company_id = me.company_id
    and e.status = 'active'
    and e.role <> 'owner'                         -- the owner has no holiday balance
    and (me.role in ('owner', 'hr') or (me.team_id is not null and e.team_id = me.team_id))
  order by e.full_name;
end;
$$;

revoke execute on function public.team_balances(int) from public, anon;
grant  execute on function public.team_balances(int) to authenticated;