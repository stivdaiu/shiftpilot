-- =====================================================================
-- ShiftPilot · Step 21 · Schedule questions for the assistant (read-only)
-- =====================================================================
--   day_schedule(on_day)                       who works / is off on a day
--   cover_candidates(on_day, from, to, team)   who could take a shift (planners only)
-- Both use the real schedule from 0018 (regular week + changed days − time off) and the same
-- visibility as the app: owner/HR every team; a manager or employee their own team (and themselves).

-- ---------- 1. Who works (or is off) on a day ---------------------------------------
create or replace function public.day_schedule(on_day date)
returns table (
  employee_id uuid, full_name text, team_name text, role public.app_role,
  start_time time, end_time time, hours numeric, template_name text, source text, note text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if on_day is null then
    raise exception 'Choose a day.' using errcode = 'P0001';
  end if;

  return query
  select e.id, e.full_name, t.name, e.role,
         x.start_time, x.end_time,
         case when x.start_time is not null then round(private.shift_hours(x.start_time, x.end_time), 1) end,
         st.name, x.source,
         -- the time-off type is private: only planners (and the person) see it
         case when x.source = 'time_off' and me.role = 'employee' and e.id <> me.id then null else x.note end
  from private.effective_shifts(me.company_id, on_day, on_day) x
  join public.employees e on e.id = x.employee_id
  left join public.teams t on t.id = e.team_id
  left join public.shift_templates st on st.id = x.template_id
  where me.role in ('owner', 'hr')
     or e.id = me.id
     or (me.team_id is not null and e.team_id = me.team_id)
  order by t.name nulls last, x.start_time nulls last, e.full_name;
end;
$$;

-- ---------- 2. Who could cover a shift ----------------------------------------------
-- For owner/HR/managers. Everyone in the team(s) the caller plans who is active, not owner/HR,
-- not on approved time off that day and not already working at that time.
-- Each person comes with what to weigh: rest before/after, a pending time-off request, and the
-- week's hours with this shift added. Best first: no problems, then fewer hours this week.
create or replace function public.cover_candidates(on_day date, from_time time, to_time time, for_team uuid default null)
returns table (
  employee_id uuid, full_name text, team_name text,
  week_hours numeric, contract_hours numeric, over_contract boolean,
  short_rest boolean, pending_time_off boolean, works_that_day boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me   public.employees;
  ws   date;
  want tsrange;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if me.role = 'employee' then
    raise exception 'Only owners, HR and managers look for cover.' using errcode = 'P0001';
  end if;
  if on_day is null or from_time is null or to_time is null then
    raise exception 'Give a day and a start and end time.' using errcode = 'P0001';
  end if;
  if private.shift_hours(from_time, to_time) not between 0.5 and 16 then
    raise exception 'A shift must be between 30 minutes and 16 hours long.' using errcode = 'P0001';
  end if;
  if me.role = 'manager' and for_team is not null and for_team is distinct from me.team_id then
    raise exception 'You can only plan your own team.' using errcode = 'P0001';
  end if;

  ws   := private.week_monday(on_day);
  want := private.shift_range(on_day, from_time, to_time);

  return query
  with people as (
    select e.id, e.full_name, t.name as team_name, e.contract_hours_per_week as contract
    from public.employees e
    left join public.teams t on t.id = e.team_id
    where e.company_id = me.company_id
      and e.status = 'active'
      and e.role not in ('owner', 'hr')
      and (e.start_date is null or e.start_date <= on_day)
      and case
            when me.role = 'manager' then e.team_id is not distinct from me.team_id and me.team_id is not null
            when for_team is not null then e.team_id = for_team
            else true
          end
  ),
  sched as (   -- the week, plus a day either side (for rest and overnight shifts)
    select x.* from private.effective_shifts(me.company_id, least(ws, on_day - 1), greatest(ws + 6, on_day + 1)) x
    join people p on p.id = x.employee_id
  ),
  facts as (
    select p.id, p.full_name, p.team_name, p.contract,
           coalesce((select sum(private.shift_hours(s.start_time, s.end_time)) from sched s
                     where s.employee_id = p.id and s.start_time is not null
                       and s.day between ws and ws + 6), 0)
             + private.shift_hours(from_time, to_time) as week_hours,
           exists (select 1 from sched s where s.employee_id = p.id and s.source = 'time_off' and s.day = on_day) as away,
           exists (select 1 from sched s where s.employee_id = p.id and s.start_time is not null
                   and private.shift_range(s.day, s.start_time, s.end_time) && want) as busy,
           exists (select 1 from sched s where s.employee_id = p.id and s.start_time is not null
                   and not (private.shift_range(s.day, s.start_time, s.end_time) && want)
                   and (   (lower(want) - upper(private.shift_range(s.day, s.start_time, s.end_time))) between interval '0' and interval '11 hours'
                        or (lower(private.shift_range(s.day, s.start_time, s.end_time)) - upper(want)) between interval '0' and interval '11 hours')) as short_rest,
           exists (select 1 from public.leave_requests r
                   where r.employee_id = p.id and r.status = 'pending'
                     and on_day between r.start_date and r.end_date) as pending,
           exists (select 1 from sched s where s.employee_id = p.id and s.start_time is not null and s.day = on_day) as that_day
    from people p
  )
  select f.id, f.full_name, f.team_name, round(f.week_hours, 1), f.contract,
         f.week_hours > f.contract, f.short_rest, f.pending, f.that_day
  from facts f
  where not f.away and not f.busy
  order by (f.week_hours > f.contract) or f.short_rest or f.pending,   -- no problems first
           f.week_hours, f.full_name
  limit 20;
end;
$$;

revoke execute on function public.day_schedule(date)                       from public, anon;
revoke execute on function public.cover_candidates(date, time, time, uuid) from public, anon;
grant  execute on function public.day_schedule(date)                       to authenticated;
grant  execute on function public.cover_candidates(date, time, time, uuid) to authenticated;