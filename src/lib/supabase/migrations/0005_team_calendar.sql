-- =====================================================================
-- ShiftPilot · Step 10 · Team calendar
-- =====================================================================
-- One function that returns "who is off" for a date range.
-- What you see depends on your role:
--   owner / HR -> everyone in the company, with leave type, approved + waiting
--   manager    -> their team, with leave type, approved + waiting
--   employee   -> their team; for teammates only APPROVED time off and no
--                 leave type (so nobody sees that a colleague is on sick leave)
-- Each person appears at least once (with empty leave columns if not off),
-- so the calendar can show a row for everyone.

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
-- (the output columns share names with table columns; this tells Postgres to read the table columns)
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

revoke execute on function public.team_calendar(date, date) from public, anon;
grant  execute on function public.team_calendar(date, date) to authenticated;