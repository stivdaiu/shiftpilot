-- =====================================================================
-- ShiftPilot · Step 20b · Regular schedule + one-day changes (no weekly publishing)
-- =====================================================================
-- Each person has a REGULAR WEEK (e.g. Mon–Fri Morning 08–16). It repeats every week by itself.
-- The owner, HR or their manager can:
--   * change the regular week "from a date"  -> set_regular_week()
--   * change ONE day (other times, extra shift, or a day off) -> change_day()
--   * put a changed day back to the regular week -> reset_day()
-- Approved time off always wins: those days show as time off, the shift disappears by itself.
-- Nothing is published: people always see their schedule, and get a notification when a day
-- in the next 14 days, or their regular week, changes.
--
-- Tables after this step:
--   shift_templates     (from 0017) the shift types: Morning, Evening…
--   regular_shifts      NEW  the regular week, with a start (and end) date
--   shift_day_changes   NEW  "this day is changed": only the day's own shifts count (none = day off)
--   shifts              (from 0017) the shifts of a changed day
-- schedule_weeks, publish_week, unpublish_week and copy_week are removed.

-- ---------- 1. Remove weekly publishing ---------------------------------------------
drop policy if exists "View shifts by role" on public.shifts;
drop function if exists public.publish_week(uuid, date);
drop function if exists public.unpublish_week(uuid, date);
drop function if exists public.copy_week(uuid, date, date);
drop function if exists public.schedule_warnings(uuid, date);
drop table if exists public.schedule_weeks;

-- Shifts are now written only through change_day() (below), never directly.
revoke insert, update, delete on public.shifts from authenticated;

-- People see shifts of their own team (and their own) at any time.
create policy "View shifts" on public.shifts for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      (select private.my_role()) in ('owner', 'hr')
      or employee_id = (select private.my_employee_id())
      or (team_id is not null and team_id = (select private.my_team_id()))
    )
  );

-- ---------- 2. Who may plan this person? -------------------------------------------
-- Owner/HR: anyone except owner and HR. Manager: people in their own team. Employees: nobody.
-- Raises a friendly message when the answer is no; returns the person when yes.
create or replace function private.plannable_employee(emp_id uuid)
returns public.employees
language plpgsql stable security definer set search_path = ''
as $$
declare
  me  public.employees;
  emp public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if me.role = 'employee' then
    raise exception 'Only owners, HR and managers plan shifts.' using errcode = 'P0001';
  end if;

  select * into emp from public.employees e where e.id = emp_id and e.company_id = me.company_id;
  if emp.id is null then
    raise exception 'Choose someone from your company.' using errcode = 'P0001';
  end if;
  if emp.role in ('owner', 'hr') then
    raise exception 'Owner and HR aren''t scheduled.' using errcode = 'P0001';
  end if;
  if emp.status = 'inactive' then
    raise exception '% is no longer active, so they can''t be scheduled.', emp.full_name using errcode = 'P0001';
  end if;
  if me.role = 'manager' and (emp.team_id is null or emp.team_id is distinct from me.team_id) then
    raise exception 'You can only plan your own team.' using errcode = 'P0001';
  end if;
  return emp;
end;
$$;

-- "Mon 4 Jan"
create or replace function private.short_day(d date)
returns text language sql immutable set search_path = ''
as $$ select to_char(d, 'FMDy FMDD Mon') $$;

-- ---------- 3. The regular week ----------------------------------------------------
create table public.regular_shifts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  employee_id uuid not null,
  weekday     smallint not null check (weekday between 1 and 7),   -- 1 = Monday … 7 = Sunday
  start_time  time not null check (start_time < '24:00'),
  end_time    time not null,
  template_id uuid,
  valid_from  date not null,
  valid_to    date,                                                  -- null = still in use
  created_by  uuid references public.employees (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (valid_to is null or valid_to >= valid_from),
  check ((extract(epoch from (end_time - start_time)) / 3600
          + case when end_time <= start_time then 24 else 0 end) between 0.5 and 16),
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade,
  foreign key (template_id, company_id) references public.shift_templates (id, company_id) on delete set null (template_id)
);
create index regular_shifts_employee_idx on public.regular_shifts (employee_id, weekday);
create index regular_shifts_company_idx  on public.regular_shifts (company_id);

-- ---------- 4. Changed days --------------------------------------------------------
-- A row here means: on this day, ignore the regular week; the day's shifts are the rows in
-- public.shifts for that person and day (no rows = a day off).
create table public.shift_day_changes (
  company_id  uuid not null references public.companies (id) on delete cascade,
  employee_id uuid not null,
  day         date not null,
  note        text check (char_length(note) <= 200),
  changed_by  uuid references public.employees (id) on delete set null,
  changed_at  timestamptz not null default now(),
  primary key (employee_id, day),
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade
);
create index shift_day_changes_company_day_idx on public.shift_day_changes (company_id, day);

-- Shifts saved before this step (testing in 0017) become changed days, so nothing disappears.
insert into public.shift_day_changes (company_id, employee_id, day)
select distinct s.company_id, s.employee_id, s.day from public.shifts s
on conflict do nothing;

-- ---------- 5. RLS and grants: read like shifts, write only through the functions ------
alter table public.regular_shifts    enable row level security;
alter table public.shift_day_changes enable row level security;

create policy "View regular shifts" on public.regular_shifts for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      (select private.my_role()) in ('owner', 'hr')
      or employee_id = (select private.my_employee_id())
      or exists (
        select 1 from public.employees e
        where e.id = regular_shifts.employee_id
          and e.team_id is not null and e.team_id = (select private.my_team_id())
      )
    )
  );

create policy "View changed days" on public.shift_day_changes for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      (select private.my_role()) in ('owner', 'hr')
      or employee_id = (select private.my_employee_id())
      or exists (
        select 1 from public.employees e
        where e.id = shift_day_changes.employee_id
          and e.team_id is not null and e.team_id = (select private.my_team_id())
      )
    )
  );

revoke all on public.regular_shifts, public.shift_day_changes from public, anon, authenticated;
grant select on public.regular_shifts, public.shift_day_changes to authenticated;

-- ---------- 6. The real schedule: regular week + changed days − time off ---------------
-- One row per shift, plus one row per "time off" day and per "day off" (changed day with no
-- shifts), for the given people and days. Used by the functions below (not called directly).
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
  away as (                                   -- approved time off wins over every shift
    select distinct on (r.employee_id, days.d) r.employee_id, days.d, lt.name
    from public.leave_requests r
    join public.leave_types lt on lt.id = r.leave_type_id
    join days on days.d between r.start_date and r.end_date
    where r.company_id = company and r.status = 'approved'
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
  union all
  -- shifts of changed days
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
$$;

revoke execute on function private.effective_shifts(uuid, date, date) from public, anon, authenticated;

-- Can the caller see this team's schedule? (team null = people without a team)
--   owner/HR: every team; manager/employee: their own team.
create or replace function private.can_view_team(team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    private.my_role() in ('owner', 'hr')
    or (team is not null and team = private.my_team_id()),
    false)
$$;
revoke execute on function private.can_view_team(uuid) from public, anon;
grant  execute on function private.can_view_team(uuid) to authenticated;

-- ---------- 7. Read: a team's week, and my own shifts --------------------------------
-- One row per shift / time off / day off, plus one row with day = null for each person in the
-- team (so people with no shifts that week still get a row in the grid).
create or replace function public.week_schedule(team uuid, week_start date)
returns table (
  employee_id uuid, full_name text, role public.app_role, contract_hours numeric,
  day date, start_time time, end_time time, hours numeric,
  template_id uuid, template_name text, color text, source text, note text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  t  uuid := team;
  ws date := week_start;
  me public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if ws is null or extract(isodow from ws) <> 1 then
    raise exception 'A week starts on a Monday. Choose a Monday.' using errcode = 'P0001';
  end if;
  if not private.can_view_team(t) then
    raise exception 'You can only see your own team''s schedule.' using errcode = 'P0001';
  end if;

  return query
  with people as (
    select e.id, e.full_name, e.role,
           -- contract hours only for the people who plan
           case when me.role <> 'employee' then e.contract_hours_per_week end as contract
    from public.employees e
    where e.company_id = me.company_id
      and e.status <> 'inactive'
      and e.role not in ('owner', 'hr')
      and e.team_id is not distinct from t
  )
  select p.id, p.full_name, p.role, p.contract,
         x.day, x.start_time, x.end_time,
         case when x.start_time is not null then private.shift_hours(x.start_time, x.end_time) end,
         x.template_id, st.name, st.color, x.source, x.note
  from people p
  join private.effective_shifts(me.company_id, ws, ws + 6) x on x.employee_id = p.id
  left join public.shift_templates st on st.id = x.template_id
  union all
  select p.id, p.full_name, p.role, p.contract,
         null, null, null, null, null, null, null, null, null
  from people p
  order by 2, 5 nulls first, 6;
end;
$$;

-- The logged-in person's own shifts (and time off / days off) between two days (max 62 days).
create or replace function public.my_shifts(from_day date, to_day date)
returns table (
  day date, start_time time, end_time time, hours numeric,
  template_name text, color text, source text, note text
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
  if to_day < from_day or to_day - from_day > 62 then
    raise exception 'Choose a range of up to 2 months' using errcode = 'P0001';
  end if;

  return query
  select x.day, x.start_time, x.end_time,
         case when x.start_time is not null then private.shift_hours(x.start_time, x.end_time) end,
         st.name, st.color, x.source, x.note
  from private.effective_shifts(me.company_id, from_day, to_day) x
  left join public.shift_templates st on st.id = x.template_id
  where x.employee_id = me.id
  order by x.day, x.start_time nulls first;
end;
$$;

-- A person's regular week as it is on a given day (for the "Regular week" form).
create or replace function public.regular_week(emp uuid, on_day date default current_date)
returns table (weekday smallint, start_time time, end_time time, template_id uuid, valid_from date, valid_to date)
language sql stable security invoker set search_path = ''
as $$
  select rs.weekday, rs.start_time, rs.end_time, rs.template_id, rs.valid_from, rs.valid_to
  from public.regular_shifts rs
  where rs.employee_id = emp
    and on_day >= rs.valid_from and (rs.valid_to is null or on_day <= rs.valid_to)
  order by rs.weekday, rs.start_time
$$;

-- ---------- 8. Write: the regular week, one day, back to regular ----------------------
-- Checks a list of shifts: [{start_time, end_time, template_id}] — returns them sorted.
-- Times must be 30 min–16 h, templates from this company, and no overlaps inside the list.
create or replace function private.check_shift_list(company uuid, list jsonb, label text)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  a record;
  b record;
begin
  if jsonb_typeof(coalesce(list, '[]'::jsonb)) <> 'array' then
    raise exception 'Shifts must be a list.' using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(list, '[]'::jsonb)) > 4 then
    raise exception 'At most 4 shifts on %.', label using errcode = 'P0001';
  end if;
  for a in
    select (x ->> 'start_time')::time as s, (x ->> 'end_time')::time as e,
           nullif(x ->> 'template_id', '')::uuid as tpl, ord
    from jsonb_array_elements(coalesce(list, '[]'::jsonb)) with ordinality as j(x, ord)
  loop
    if a.s is null or a.e is null then
      raise exception 'Give every shift on % a start and end time.', label using errcode = 'P0001';
    end if;
    if a.s >= '24:00' then
      raise exception 'Start the shift before 24:00.' using errcode = 'P0001';
    end if;
    if private.shift_hours(a.s, a.e) not between 0.5 and 16 then
      raise exception 'A shift must be between 30 minutes and 16 hours long.' using errcode = 'P0001';
    end if;
    if a.tpl is not null and not exists (
      select 1 from public.shift_templates st where st.id = a.tpl and st.company_id = company
    ) then
      raise exception 'That shift type doesn''t exist.' using errcode = 'P0001';
    end if;
    for b in
      select (x ->> 'start_time')::time as s, (x ->> 'end_time')::time as e, ord
      from jsonb_array_elements(list) with ordinality as j(x, ord)
    loop
      if b.ord > a.ord and private.shift_range(date '2000-01-03', a.s, a.e)
                           && private.shift_range(date '2000-01-03', b.s, b.e) then
        raise exception 'Two shifts on % overlap (%–% and %–%).', label,
          private.hhmm(a.s), private.hhmm(a.e), private.hhmm(b.s), private.hhmm(b.e)
          using errcode = 'P0001';
      end if;
    end loop;
  end loop;
end;
$$;
revoke execute on function private.check_shift_list(uuid, jsonb, text) from public, anon, authenticated;

-- Set a person's regular week, starting on from_day (today or later).
-- week = [{"weekday":1,"start_time":"08:00","end_time":"16:00","template_id":"…"}, …]
-- An empty list = no regular shifts from that day.
-- The old regular week stays for the days before from_day; later plans are replaced.
create or replace function public.set_regular_week(emp uuid, from_day date, week jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  person public.employees := private.plannable_employee(emp);
  me     uuid := private.my_employee_id();
  wd     int;
  had    boolean;
begin
  if from_day is null or from_day < current_date then
    raise exception 'Choose today or a later day for the change to start.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(coalesce(week, '[]'::jsonb)) <> 'array' then
    raise exception 'The week must be a list of shifts.' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(week, '[]'::jsonb)) x
    where (x ->> 'weekday') is null or (x ->> 'weekday')::int not between 1 and 7
  ) then
    raise exception 'Every shift needs a day of the week (Monday to Sunday).' using errcode = 'P0001';
  end if;
  for wd in 1..7 loop
    perform private.check_shift_list(
      person.company_id,
      coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(week, '[]'::jsonb)) x
                where (x ->> 'weekday')::int = wd), '[]'::jsonb),
      to_char(date '2000-01-02' + wd, 'FMDay'));   -- 2000-01-03 is a Monday
  end loop;

  perform pg_advisory_xact_lock(hashtextextended('regular:' || person.id::text, 0));
  select exists (select 1 from public.regular_shifts where employee_id = person.id) into had;

  delete from public.regular_shifts where employee_id = person.id and valid_from >= from_day;
  update public.regular_shifts set valid_to = from_day - 1
  where employee_id = person.id and (valid_to is null or valid_to >= from_day);

  insert into public.regular_shifts
    (company_id, employee_id, weekday, start_time, end_time, template_id, valid_from, created_by)
  select person.company_id, person.id, (x ->> 'weekday')::smallint,
         (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'template_id', '')::uuid, from_day, me
  from jsonb_array_elements(coalesce(week, '[]'::jsonb)) x;

  if person.status = 'active' and person.id is distinct from me then
    perform private.notify(
      person.company_id, person.id, 'schedule_changed',
      case when had then 'Your regular schedule changes from ' || private.short_day(from_day)
           else 'Your regular schedule starts ' || private.short_day(from_day) end,
      'Open Schedule to see your shifts.',
      '/schedule?week=' || to_char(private.week_monday(from_day), 'YYYY-MM-DD'), null);
  end if;
end;
$$;

-- Change ONE day for one person. day_shifts = the shifts that day ([] = a day off).
-- Replaces what was planned for that day; the regular week stays the same.
create or replace function public.change_day(emp uuid, on_day date, day_shifts jsonb, day_note text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  person public.employees := private.plannable_employee(emp);
  me     uuid := private.my_employee_id();
  times  text;
begin
  if on_day is null then
    raise exception 'Choose a day.' using errcode = 'P0001';
  end if;
  if char_length(day_note) > 200 then
    raise exception 'Keep the note under 200 characters.' using errcode = 'P0001';
  end if;
  perform private.check_shift_list(person.company_id, day_shifts, private.short_day(on_day));

  insert into public.shift_day_changes (company_id, employee_id, day, note, changed_by, changed_at)
  values (person.company_id, person.id, on_day, nullif(btrim(day_note), ''), me, now())
  on conflict (employee_id, day)
  do update set note = excluded.note, changed_by = excluded.changed_by, changed_at = now();

  delete from public.shifts where employee_id = person.id and day = on_day;
  -- the shifts trigger (0017) checks time off, overlaps with the days around, and the team
  insert into public.shifts (employee_id, day, start_time, end_time, template_id, note)
  select person.id, on_day, (x ->> 'start_time')::time, (x ->> 'end_time')::time,
         nullif(x ->> 'template_id', '')::uuid, null
  from jsonb_array_elements(coalesce(day_shifts, '[]'::jsonb)) x
  order by (x ->> 'start_time')::time;

  -- tell them, when the day is in the next 14 days
  if person.status = 'active' and person.id is distinct from me
     and on_day between current_date and current_date + 14 then
    select string_agg(private.hhmm(s.start_time) || '–' || private.hhmm(s.end_time), ', ' order by s.start_time)
      into times
    from public.shifts s where s.employee_id = person.id and s.day = on_day;
    perform private.notify(
      person.company_id, person.id, 'schedule_changed',
      case when times is null then 'You''re off on ' || private.short_day(on_day)
           else 'Your shift on ' || private.short_day(on_day) || ' changed: ' || times end,
      nullif(btrim(day_note), ''),
      '/schedule?week=' || to_char(private.week_monday(on_day), 'YYYY-MM-DD'), null);
  end if;
end;
$$;

-- Put a changed day back to the regular week.
create or replace function public.reset_day(emp uuid, on_day date)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  person public.employees := private.plannable_employee(emp);
  me     uuid := private.my_employee_id();
  times  text;
begin
  delete from public.shifts where employee_id = person.id and day = on_day;
  delete from public.shift_day_changes where employee_id = person.id and day = on_day;
  if not found then
    return;   -- the day wasn't changed
  end if;

  if person.status = 'active' and person.id is distinct from me
     and on_day between current_date and current_date + 14 then
    select string_agg(private.hhmm(x.start_time) || '–' || private.hhmm(x.end_time), ', ' order by x.start_time)
      into times
    from private.effective_shifts(person.company_id, on_day, on_day) x
    where x.employee_id = person.id and x.start_time is not null;
    perform private.notify(
      person.company_id, person.id, 'schedule_changed',
      'Your shift on ' || private.short_day(on_day) || ' is back to normal'
        || coalesce(': ' || times, ': day off'),
      null,
      '/schedule?week=' || to_char(private.week_monday(on_day), 'YYYY-MM-DD'), null);
  end if;
end;
$$;

-- ---------- 9. Warnings (shown, never blocking), on the real schedule ------------------
--   hours    planned hours in the week > contract hours
--   rest     less than 11 hours between two shifts (or two shifts overlap)
--   holiday  a shift on a public holiday
--   conflict a shift on a day with time off waiting for a decision
create or replace function public.schedule_warnings(team uuid, week_start date)
returns table (employee_id uuid, day date, kind text, message text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  t  uuid := team;
  ws date := week_start;
  me public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null or me.role = 'employee' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if ws is null or extract(isodow from ws) <> 1 then
    raise exception 'A week starts on a Monday. Choose a Monday.' using errcode = 'P0001';
  end if;
  if not private.can_view_team(t) then
    raise exception 'You can only see your own team''s schedule.' using errcode = 'P0001';
  end if;

  return query
  with people as (
    select e.id, e.contract_hours_per_week as contract from public.employees e
    where e.company_id = me.company_id and e.status <> 'inactive'
      and e.role not in ('owner', 'hr') and e.team_id is not distinct from t
  ),
  wk as (   -- this week, plus the Sunday before (for rest times)
    select x.employee_id, x.day,
           private.shift_range(x.day, x.start_time, x.end_time) as r,
           private.shift_hours(x.start_time, x.end_time) as h
    from private.effective_shifts(me.company_id, ws - 1, ws + 6) x
    join people p on p.id = x.employee_id
    where x.start_time is not null
  ),
  hours as (
    select p.id, null::date, 'hours'::text,
           'Planned ' || private.fmt_hours(sum(w.h)) || ', contract ' || private.fmt_hours(p.contract)
    from people p join wk w on w.employee_id = p.id and w.day >= ws
    group by p.id, p.contract
    having sum(w.h) > p.contract
  ),
  ordered as (
    select w.employee_id, w.day, w.r,
           lag(w.r) over (partition by w.employee_id order by lower(w.r)) as prev
    from wk w
  ),
  rest as (
    select o.employee_id, o.day, 'rest'::text,
           case when lower(o.r) < upper(o.prev)
                then 'Overlaps the shift ending ' || to_char(upper(o.prev), 'HH24:MI')
                else 'Only ' || private.fmt_hours(extract(epoch from (lower(o.r) - upper(o.prev)))::numeric / 3600)
                     || ' rest after the shift ending ' || to_char(upper(o.prev), 'HH24:MI')
                     || ' (11h recommended)' end
    from ordered o
    where o.prev is not null and o.day >= ws
      and lower(o.r) - upper(o.prev) < interval '11 hours'
  ),
  holiday as (
    select distinct w.employee_id, w.day, 'holiday'::text, 'Public holiday: ' || h.name
    from wk w
    join public.company_holidays h on h.company_id = me.company_id and h.day = w.day
    where w.day >= ws
  ),
  conflict as (
    select distinct on (w.employee_id, w.day) w.employee_id, w.day, 'conflict'::text,
           'Asked for time off that day (' || lt.name || ', waiting for a decision)'
    from wk w
    join public.leave_requests r
      on r.employee_id = w.employee_id and r.status = 'pending'
     and w.day between r.start_date and r.end_date
    join public.leave_types lt on lt.id = r.leave_type_id
    where w.day >= ws
    order by w.employee_id, w.day
  )
  select * from (
    select * from hours
    union all select * from rest
    union all select * from holiday
    union all select * from conflict
  ) all_warnings
  order by 2 nulls first, 1, 3;
end;
$$;

-- ---------- 10. Notification kind ------------------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'request_approved', 'request_rejected', 'decision_changed',
  'needs_decision', 'review_requested', 'request_cancelled',
  'schedule_published', 'schedule_changed'));

-- ---------- 11. Grants ---------------------------------------------------------------
revoke execute on function private.plannable_employee(uuid)                from public, anon, authenticated;
revoke execute on function private.short_day(date)                         from public, anon;
grant  execute on function private.short_day(date)                         to authenticated;

revoke execute on function public.week_schedule(uuid, date)               from public, anon;
revoke execute on function public.my_shifts(date, date)                   from public, anon;
revoke execute on function public.regular_week(uuid, date)                from public, anon;
revoke execute on function public.set_regular_week(uuid, date, jsonb)     from public, anon;
revoke execute on function public.change_day(uuid, date, jsonb, text)     from public, anon;
revoke execute on function public.reset_day(uuid, date)                   from public, anon;
revoke execute on function public.schedule_warnings(uuid, date)           from public, anon;
grant  execute on function public.week_schedule(uuid, date)               to authenticated;
grant  execute on function public.my_shifts(date, date)                   to authenticated;
grant  execute on function public.regular_week(uuid, date)                to authenticated;
grant  execute on function public.set_regular_week(uuid, date, jsonb)     to authenticated;
grant  execute on function public.change_day(uuid, date, jsonb, text)     to authenticated;
grant  execute on function public.reset_day(uuid, date)                   to authenticated;
grant  execute on function public.schedule_warnings(uuid, date)           to authenticated;