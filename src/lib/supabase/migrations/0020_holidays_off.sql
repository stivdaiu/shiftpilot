-- =====================================================================
-- ShiftPilot · Step 21b · Public holidays are days off in the schedule
-- =====================================================================
-- Before: regular shifts also ran on public holidays (with a note).
-- Now:    on a public holiday nobody works by default. The day shows the holiday
--         (source = 'holiday', note = its name, e.g. "Christmas Day") with 0 hours.
--         To open on a holiday, the manager changes that day for someone (change_day):
--         that shift counts, with the "public holiday" note as before.
--         Time off over a holiday shows the holiday (it isn't a leave day anyway).
-- Everything reads this one function: Schedule, My shifts, dashboard, warnings, cover and the AI.

create or replace function private.effective_shifts(company uuid, from_day date, to_day date)
returns table (
  employee_id uuid, day date, start_time time, end_time time,
  template_id uuid, source text, note text
)
language sql stable security definer set search_path = ''
as $$
  with days as (
    select generate_series(from_day, to_day, interval '1 day')::date as d
  ),
  people as (
    select e.id, e.start_date from public.employees e
    where e.company_id = company and e.status <> 'inactive' and e.role not in ('owner', 'hr')
  ),
  holidays as (                               -- public holidays: a day off unless the day was changed
    select h.day as d, h.name from public.company_holidays h
    where h.company_id = company and h.day between from_day and to_day
  ),
  away as (                                   -- approved time off wins over every shift (not on holidays)
    select distinct on (r.employee_id, days.d) r.employee_id, days.d, lt.name
    from public.leave_requests r
    join public.leave_types lt on lt.id = r.leave_type_id
    join days on days.d between r.start_date and r.end_date
    where r.company_id = company and r.status = 'approved'
      and not exists (select 1 from holidays h where h.d = days.d)
    order by r.employee_id, days.d, r.start_date
  ),
  changed as (
    select c.employee_id, c.day, c.note from public.shift_day_changes c
    where c.company_id = company and c.day between from_day and to_day
  )
  -- regular shifts on days that are not changed and not time off (and after their start date)
  select p.id, days.d, rs.start_time, rs.end_time, rs.template_id, 'regular', null::text
  from people p
  cross join days
  join public.regular_shifts rs
    on rs.employee_id = p.id
   and rs.weekday = extract(isodow from days.d)
   and days.d >= rs.valid_from
   and (rs.valid_to is null or days.d <= rs.valid_to)
  where (p.start_date is null or days.d >= p.start_date)
    and not exists (select 1 from changed c where c.employee_id = p.id and c.day = days.d)
    and not exists (select 1 from away a where a.employee_id = p.id and a.d = days.d)
    and not exists (select 1 from holidays h where h.d = days.d)
  union all
  -- shifts of changed days (a manager can plan someone on a holiday this way)
  select s.employee_id, s.day, s.start_time, s.end_time, s.template_id, 'changed', c.note
  from public.shifts s
  join changed c on c.employee_id = s.employee_id and c.day = s.day
  join people p on p.id = s.employee_id
  where not exists (select 1 from away a where a.employee_id = s.employee_id and a.d = s.day)
  union all
  -- changed days with no shifts = a day off
  select c.employee_id, c.day, null, null, null, 'day_off', c.note
  from changed c
  join people p on p.id = c.employee_id
  where not exists (select 1 from public.shifts s where s.employee_id = c.employee_id and s.day = c.day)
    and not exists (select 1 from away a where a.employee_id = c.employee_id and a.d = c.day)
  union all
  -- time off
  select a.employee_id, a.d, null, null, null, 'time_off', a.name
  from away a
  join people p on p.id = a.employee_id
  union all
  -- public holidays (for people who started, and whose day wasn't changed)
  select p.id, h.d, null, null, null, 'holiday', h.name
  from people p
  cross join holidays h
  where (p.start_date is null or h.d >= p.start_date)
    and not exists (select 1 from changed c where c.employee_id = p.id and c.day = h.d)
$$;

revoke execute on function private.effective_shifts(uuid, date, date) from public, anon, authenticated;