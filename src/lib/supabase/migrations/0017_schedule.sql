-- =====================================================================
-- ShiftPilot · Step 20 · Schedule: shift types, shifts, published weeks
-- =====================================================================
-- Who plans:   owner / HR -> everyone in the company (except owner and HR, who aren't scheduled)
--              manager    -> only their own team
--              employee   -> nobody (they only see their shifts)
-- Who sees:    owner / HR -> every shift; manager -> their team's shifts (drafts too);
--              employee   -> their own and their team's shifts, only in PUBLISHED weeks.
--
-- A week is published per team (team_id null = the people without a team).
-- A week with no row in schedule_weeks is a draft.
--
-- Times: a shift is a day + start time + end time. When the end is before (or equal to)
-- the start, the shift ends the next day: 22:00–06:00 is 8 hours. 24:00 means midnight
-- at the end of the day, so 16:00–24:00 is 8 hours.

-- ---------- 1. Small helpers --------------------------------------------------
-- Hours of a shift, counting the next day for overnight shifts.
create or replace function private.shift_hours(from_time time, to_time time)
returns numeric language sql immutable set search_path = ''
as $$
  select (extract(epoch from (to_time - from_time)) / 3600
          + case when to_time <= from_time then 24 else 0 end)::numeric
$$;

-- When a shift starts and ends, as a time range (for overlaps and rest times).
create or replace function private.shift_range(on_day date, from_time time, to_time time)
returns tsrange language sql immutable set search_path = ''
as $$
  select tsrange(on_day + from_time,
                 on_day + from_time + make_interval(secs => private.shift_hours(from_time, to_time) * 3600))
$$;

-- The Monday of the week a day is in.
create or replace function private.week_monday(d date)
returns date language sql immutable set search_path = ''
as $$
  select d - (extract(isodow from d)::int - 1)
$$;

-- "16:00", "24:00"
create or replace function private.hhmm(t time)
returns text language sql immutable set search_path = ''
as $$
  select to_char(t, 'HH24:MI')
$$;

-- "46h", "7.5h"
create or replace function private.fmt_hours(h numeric)
returns text language sql immutable set search_path = ''
as $$
  select trim(trailing '.' from trim(trailing '0' from to_char(round(h, 1), 'FM9990.0'))) || 'h'
$$;

-- Can the logged-in user plan shifts for this team? (team null = people without a team)
--   owner / HR -> any team, and the people without one
--   manager    -> only their own team
create or replace function private.can_plan_team(team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    private.my_role() in ('owner', 'hr')
    or (private.my_role() = 'manager' and team is not null and team = private.my_team_id()),
    false)
$$;

-- Same question for the functions below, but with a friendly message when the answer is no.
create or replace function private.check_can_plan(team uuid, week_start date)
returns void language plpgsql stable security definer set search_path = ''
as $$
declare
  me public.employees;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if me.role = 'employee' then
    raise exception 'Only owners, HR and managers plan shifts.' using errcode = 'P0001';
  end if;
  if week_start is null or extract(isodow from week_start) <> 1 then
    raise exception 'A week starts on a Monday. Choose a Monday.' using errcode = 'P0001';
  end if;
  if team is not null and not exists (
    select 1 from public.teams t where t.id = team and t.company_id = me.company_id
  ) then
    raise exception 'That team doesn''t exist.' using errcode = 'P0001';
  end if;
  if me.role = 'manager' and (team is null or team is distinct from me.team_id) then
    raise exception 'You can only plan your own team.' using errcode = 'P0001';
  end if;
end;
$$;

-- ---------- 2. Shift types (templates) -----------------------------------------
-- "Morning 08:00–16:00". Company-wide. Never deleted (old shifts point to them): archive instead.
create table public.shift_templates (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 40),
  start_time time not null check (start_time < '24:00'),
  end_time   time not null,
  color      text not null default 'other' check (color in ('morning', 'evening', 'night', 'other')),
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  check ((extract(epoch from (end_time - start_time)) / 3600
          + case when end_time <= start_time then 24 else 0 end) between 0.5 and 16),
  unique (id, company_id)   -- lets shifts reference (template, company) together
);

create unique index shift_templates_company_name_ci on public.shift_templates (company_id, lower(name));

create or replace function private.check_shift_template()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.name := btrim(regexp_replace(coalesce(new.name, ''), '\s+', ' ', 'g'));
  if new.name = '' or char_length(new.name) > 40 then
    raise exception 'Give the shift a name of up to 40 characters.' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.shift_templates
    where company_id = new.company_id and lower(name) = lower(new.name) and id <> new.id
  ) then
    raise exception 'There is already a shift called "%".', new.name using errcode = 'P0001';
  end if;

  if new.start_time >= '24:00' then
    raise exception 'Start the shift before 24:00.' using errcode = 'P0001';
  end if;
  if private.shift_hours(new.start_time, new.end_time) not between 0.5 and 16 then
    raise exception 'A shift must be between 30 minutes and 16 hours long.' using errcode = 'P0001';
  end if;

  -- at most 20 in use (archived ones don't count)
  if not new.archived and (tg_op = 'INSERT' or old.archived) and (
    select count(*) from public.shift_templates
    where company_id = new.company_id and not archived and id <> new.id
  ) >= 20 then
    raise exception 'A company can have at most 20 shift types. Archive one you no longer use.'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;

create trigger shift_templates_check
  before insert or update on public.shift_templates
  for each row execute function private.check_shift_template();

-- ---------- 3. Shifts ----------------------------------------------------------
create table public.shifts (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies (id) on delete cascade,
  team_id     uuid,                                   -- copied from the employee (see the trigger)
  employee_id uuid not null,
  day         date not null,
  start_time  time not null check (start_time < '24:00'),
  end_time    time not null,
  template_id uuid,
  note        text check (char_length(note) <= 200),
  created_by  uuid references public.employees (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check ((extract(epoch from (end_time - start_time)) / 3600
          + case when end_time <= start_time then 24 else 0 end) between 0.5 and 16),
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade,
  foreign key (team_id, company_id)     references public.teams (id, company_id) on delete set null (team_id),
  foreign key (template_id, company_id) references public.shift_templates (id, company_id) on delete set null (template_id)
);

create index shifts_company_day_idx  on public.shifts (company_id, day);
create index shifts_employee_day_idx on public.shifts (employee_id, day);
create index shifts_team_day_idx     on public.shifts (team_id, day);

-- ---------- 4. Published weeks -------------------------------------------------
create table public.schedule_weeks (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies (id) on delete cascade,
  team_id      uuid,                                  -- null = the people without a team
  week_start   date not null check (extract(isodow from week_start) = 1),  -- always a Monday
  published_at timestamptz not null default now(),
  published_by uuid default private.my_employee_id() references public.employees (id) on delete set null,
  foreign key (team_id, company_id) references public.teams (id, company_id) on delete cascade
);

-- one row per team and week ("no team" counts as one team)
create unique index schedule_weeks_one_per_week
  on public.schedule_weeks (company_id, coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid), week_start);

-- ---------- 5. Rules checked on every shift ------------------------------------
create or replace function private.check_shift()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  emp     public.employees;
  caller  public.app_role := private.my_role();
  changed boolean;
  away    text;
  clash   record;
begin
  select * into emp from public.employees where id = new.employee_id;
  if emp.id is null
     or ((select auth.uid()) is not null and emp.company_id is distinct from private.my_company_id()) then
    raise exception 'Choose someone from your company.' using errcode = 'P0001';
  end if;

  changed := tg_op = 'INSERT'
             or new.employee_id <> old.employee_id or new.day <> old.day
             or new.start_time <> old.start_time or new.end_time <> old.end_time;

  -- Who can be scheduled: active or invited people, never owner or HR.
  if changed and emp.status = 'inactive' then
    raise exception '% is no longer active, so they can''t be scheduled.', emp.full_name using errcode = 'P0001';
  end if;
  if changed and emp.role in ('owner', 'hr') then
    raise exception 'Owner and HR aren''t scheduled.' using errcode = 'P0001';
  end if;

  -- The shift always belongs to the employee's company and team (whatever the browser sent).
  new.company_id := emp.company_id;
  new.team_id    := emp.team_id;

  -- Who can plan: owner/HR everyone, a manager only their own team, employees never.
  -- (No logged-in user = the database itself, e.g. the SQL editor: no role checks.)
  if (select auth.uid()) is not null then
    if caller is null then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
    if caller = 'employee' then
      raise exception 'Only owners, HR and managers plan shifts.' using errcode = 'P0001';
    end if;
    if caller = 'manager' and (emp.team_id is null or emp.team_id is distinct from private.my_team_id()) then
      raise exception 'You can only plan your own team.' using errcode = 'P0001';
    end if;
  end if;

  -- Tidy fields, and keep who made it and when.
  new.note := nullif(btrim(new.note), '');
  if char_length(new.note) > 200 then
    raise exception 'Keep the note under 200 characters.' using errcode = 'P0001';
  end if;
  if new.start_time >= '24:00' then
    raise exception 'Start the shift before 24:00.' using errcode = 'P0001';
  end if;
  if private.shift_hours(new.start_time, new.end_time) not between 0.5 and 16 then
    raise exception 'A shift must be between 30 minutes and 16 hours long.' using errcode = 'P0001';
  end if;
  if tg_op = 'INSERT' then
    new.created_by := private.my_employee_id();
    new.created_at := now();
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  new.updated_at := now();

  if not changed then
    return new;
  end if;

  -- Not on approved time off that day.
  select lt.name into away
  from public.leave_requests r
  join public.leave_types lt on lt.id = r.leave_type_id
  where r.employee_id = new.employee_id and r.status = 'approved'
    and new.day between r.start_date and r.end_date
  limit 1;
  if away is not null then
    raise exception '% is on time off that day (%).', emp.full_name, away using errcode = 'P0001';
  end if;

  -- No overlap with their other shifts (overnight ones from the day before included).
  -- The lock makes two people saving at the same moment wait for each other.
  perform pg_advisory_xact_lock(hashtextextended('shifts:' || new.employee_id::text, 0));
  select s.day, s.start_time, s.end_time into clash
  from public.shifts s
  where s.employee_id = new.employee_id
    and s.id <> new.id
    and s.day between new.day - 1 and new.day + 1
    and private.shift_range(s.day, s.start_time, s.end_time)
        && private.shift_range(new.day, new.start_time, new.end_time)
  order by s.day, s.start_time
  limit 1;
  if found then
    if clash.day = new.day then
      raise exception '% already works %–% that day.',
        emp.full_name, private.hhmm(clash.start_time), private.hhmm(clash.end_time) using errcode = 'P0001';
    else
      raise exception '% already works %–% on %.',
        emp.full_name, private.hhmm(clash.start_time), private.hhmm(clash.end_time),
        to_char(clash.day, 'FMDy FMDD Mon') using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

create trigger shifts_check
  before insert or update on public.shifts
  for each row execute function private.check_shift();

-- ---------- 6. Row-Level Security ----------------------------------------------
alter table public.shift_templates enable row level security;
alter table public.shifts          enable row level security;
alter table public.schedule_weeks  enable row level security;

-- Shift types: everyone in the company sees them; owner/HR/managers add and edit them.
create policy "Members view shift types" on public.shift_templates for select to authenticated
  using (company_id = (select private.my_company_id()));
create policy "Planners add shift types" on public.shift_templates for insert to authenticated
  with check (company_id = (select private.my_company_id())
              and (select private.my_role()) in ('owner', 'hr', 'manager'));
create policy "Planners edit shift types" on public.shift_templates for update to authenticated
  using      (company_id = (select private.my_company_id())
              and (select private.my_role()) in ('owner', 'hr', 'manager'))
  with check (company_id = (select private.my_company_id())
              and (select private.my_role()) in ('owner', 'hr', 'manager'));

-- Shifts:
--   owner / HR -> all in the company
--   manager    -> their team (drafts too)
--   employee   -> their own and their team's, only in published weeks
create policy "View shifts by role" on public.shifts for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      (select private.my_role()) in ('owner', 'hr')
      or ((select private.my_role()) = 'manager' and team_id = (select private.my_team_id()))
      or (
        (employee_id = (select private.my_employee_id()) or team_id = (select private.my_team_id()))
        and exists (
          select 1 from public.schedule_weeks w
          where w.company_id = shifts.company_id
            and coalesce(w.team_id, '00000000-0000-0000-0000-000000000000'::uuid)
                = coalesce(shifts.team_id, '00000000-0000-0000-0000-000000000000'::uuid)
            and w.week_start = private.week_monday(shifts.day)
        )
      )
    )
  );
create policy "Planners add shifts" on public.shifts for insert to authenticated
  with check (company_id = (select private.my_company_id()) and private.can_plan_team(team_id));
create policy "Planners edit shifts" on public.shifts for update to authenticated
  using      (company_id = (select private.my_company_id()) and private.can_plan_team(team_id))
  with check (company_id = (select private.my_company_id()) and private.can_plan_team(team_id));
create policy "Planners delete shifts" on public.shifts for delete to authenticated
  using (company_id = (select private.my_company_id()) and private.can_plan_team(team_id));

-- Published weeks: everyone in the company sees them; planners publish/unpublish their teams.
create policy "Members view published weeks" on public.schedule_weeks for select to authenticated
  using (company_id = (select private.my_company_id()));
create policy "Planners publish weeks" on public.schedule_weeks for insert to authenticated
  with check (company_id = (select private.my_company_id()) and private.can_plan_team(team_id));
create policy "Planners update published weeks" on public.schedule_weeks for update to authenticated
  using      (company_id = (select private.my_company_id()) and private.can_plan_team(team_id))
  with check (company_id = (select private.my_company_id()) and private.can_plan_team(team_id));
create policy "Planners unpublish weeks" on public.schedule_weeks for delete to authenticated
  using (company_id = (select private.my_company_id()) and private.can_plan_team(team_id));

-- ---------- 7. Grants: logged-in users only, and only these columns ------------
revoke all on public.shift_templates, public.shifts, public.schedule_weeks from public, anon;
revoke insert, update, delete on public.shift_templates, public.shifts, public.schedule_weeks from authenticated;

grant select on public.shift_templates, public.shifts, public.schedule_weeks to authenticated;

-- shift types: never deleted, archive instead
grant insert (company_id, name, start_time, end_time, color) on public.shift_templates to authenticated;
grant update (name, start_time, end_time, color, archived)    on public.shift_templates to authenticated;

-- shifts: company, team, author and dates are filled in by the database
grant insert (employee_id, day, start_time, end_time, template_id, note) on public.shifts to authenticated;
grant update (employee_id, day, start_time, end_time, template_id, note) on public.shifts to authenticated;
grant delete on public.shifts to authenticated;

grant insert (company_id, team_id, week_start) on public.schedule_weeks to authenticated;
grant update (published_at)                     on public.schedule_weeks to authenticated;
grant delete on public.schedule_weeks to authenticated;

revoke execute on function private.shift_hours(time, time)        from public, anon;
revoke execute on function private.shift_range(date, time, time)  from public, anon;
revoke execute on function private.week_monday(date)              from public, anon;
revoke execute on function private.hhmm(time)                     from public, anon;
revoke execute on function private.fmt_hours(numeric)             from public, anon;
revoke execute on function private.can_plan_team(uuid)            from public, anon;
revoke execute on function private.check_can_plan(uuid, date)     from public, anon;
grant  execute on function private.shift_hours(time, time)        to authenticated;
grant  execute on function private.shift_range(date, time, time)  to authenticated;
grant  execute on function private.week_monday(date)              to authenticated;
grant  execute on function private.hhmm(time)                     to authenticated;
grant  execute on function private.fmt_hours(numeric)             to authenticated;
grant  execute on function private.can_plan_team(uuid)            to authenticated;
grant  execute on function private.check_can_plan(uuid, date)     to authenticated;

-- ---------- 8. Notifications: the new kind, and links with ?week=… -------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'request_approved', 'request_rejected', 'decision_changed',
  'needs_decision', 'review_requested', 'request_cancelled',
  'schedule_published'));

alter table public.notifications drop constraint if exists notifications_link_check;
alter table public.notifications add constraint notifications_link_check
  check (link ~ '^/[a-z0-9/_-]*(\?[a-z0-9_=&-]*)?$');  -- only links inside the app

-- ---------- 9. Publish / unpublish a week --------------------------------------
-- Publishing tells everyone with a shift that week (except the person publishing).
create or replace function public.publish_week(team uuid, week_start date)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  t       uuid := team;
  ws      date := week_start;
  company uuid;
  me      uuid := private.my_employee_id();
  again   boolean;
  head    text;
  person  record;
begin
  perform private.check_can_plan(t, ws);
  company := private.my_company_id();

  select exists (
    select 1 from public.schedule_weeks w
    where w.company_id = company and w.team_id is not distinct from t and w.week_start = ws
  ) into again;

  insert into public.schedule_weeks (company_id, team_id, week_start, published_at, published_by)
  values (company, t, ws, now(), me)
  on conflict (company_id, coalesce(team_id, '00000000-0000-0000-0000-000000000000'::uuid), week_start)
  do update set published_at = excluded.published_at, published_by = excluded.published_by;

  head := 'Your shifts for the week of ' || to_char(ws, 'FMDD Mon')
          || case when again then ' changed' else ' are ready' end;

  for person in
    select s.employee_id, count(*)::int as n, sum(private.shift_hours(s.start_time, s.end_time)) as h
    from public.shifts s
    join public.employees e on e.id = s.employee_id
    where s.company_id = company
      and s.team_id is not distinct from t
      and s.day between ws and ws + 6
      and e.status = 'active'
      and e.id is distinct from me
    group by s.employee_id
  loop
    perform private.notify(
      company, person.employee_id, 'schedule_published', head,
      person.n || case when person.n = 1 then ' shift, ' else ' shifts, ' end || private.fmt_hours(person.h) || '.',
      '/schedule?week=' || to_char(ws, 'YYYY-MM-DD'), null);
  end loop;
end;
$$;

-- Back to draft: employees no longer see that week.
create or replace function public.unpublish_week(team uuid, week_start date)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  t  uuid := team;
  ws date := week_start;
begin
  perform private.check_can_plan(t, ws);
  delete from public.schedule_weeks w
  where w.company_id = private.my_company_id() and w.team_id is not distinct from t and w.week_start = ws;
end;
$$;

-- ---------- 10. Copy a week -----------------------------------------------------
-- Copies one week's shifts to another week. Shifts that break a rule (e.g. time off)
-- are skipped, not failed. A person who already has a shift on a target day keeps it:
-- that day is skipped for them.
create or replace function public.copy_week(team uuid, from_week date, to_week date)
returns table (copied int, skipped int)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  t        uuid := team;
  src      date := from_week;
  dst      date := to_week;
  company  uuid;
  s        public.shifts;
  target   date;
  made     uuid[] := '{}';   -- shifts created by this copy (more than one per day is fine)
  new_id   uuid;
  n_copied int := 0;
  n_skip   int := 0;
begin
  perform private.check_can_plan(t, src);
  perform private.check_can_plan(t, dst);
  if src = dst then
    raise exception 'Choose a different week to copy to.' using errcode = 'P0001';
  end if;
  company := private.my_company_id();

  for s in
    select * from public.shifts x
    where x.company_id = company and x.team_id is not distinct from t
      and x.day between src and src + 6
    order by x.day, x.start_time
  loop
    target := s.day + (dst - src);

    if exists (
      select 1 from public.shifts x
      where x.employee_id = s.employee_id and x.day = target and x.id <> all (made)
    ) then
      n_skip := n_skip + 1;
      continue;
    end if;

    begin
      insert into public.shifts (employee_id, day, start_time, end_time, template_id, note)
      values (s.employee_id, target, s.start_time, s.end_time, s.template_id, s.note)
      returning id into new_id;
      made := made || new_id;
      n_copied := n_copied + 1;
    exception
      when raise_exception or check_violation or foreign_key_violation or insufficient_privilege then
        n_skip := n_skip + 1;   -- the rules said no (time off, overlap, left the team…)
    end;
  end loop;

  return query select n_copied, n_skip;
end;
$$;

-- ---------- 11. Warnings (shown, never blocking) --------------------------------
-- Runs as the caller, so RLS shows only the shifts (and contracts, time off) they may see.
--   hours    planned hours in the week > contract hours
--   rest     less than 11 hours between two shifts
--   holiday  a shift on a public holiday
--   conflict a shift on a day that is now approved or pending time off
create or replace function public.schedule_warnings(team uuid, week_start date)
returns table (employee_id uuid, day date, kind text, message text)
language plpgsql stable security invoker set search_path = ''
as $$
#variable_conflict use_column
declare
  t  uuid := team;
  ws date := week_start;
begin
  if ws is null or extract(isodow from ws) <> 1 then
    raise exception 'A week starts on a Monday. Choose a Monday.' using errcode = 'P0001';
  end if;

  return query
  with
  -- this week (plus the Sunday before, for rest times), all teams the caller can see
  wk as (
    select s.id, s.employee_id, s.team_id, s.company_id, s.day,
           private.shift_range(s.day, s.start_time, s.end_time) as r,
           private.shift_hours(s.start_time, s.end_time) as h
    from public.shifts s
    where s.company_id = private.my_company_id()
      and s.day between ws - 1 and ws + 6
  ),
  -- this team's shifts this week
  mine as (
    select * from wk where wk.day >= ws and wk.team_id is not distinct from t
  ),
  people as (select distinct m.employee_id from mine m),
  hours as (
    select p.employee_id, null::date as day, 'hours'::text as kind,
           'Planned ' || private.fmt_hours(sum(w.h)) || ', contract '
             || private.fmt_hours(e.contract_hours_per_week) as message
    from people p
    join wk w on w.employee_id = p.employee_id and w.day >= ws
    join public.employees e on e.id = p.employee_id
    group by p.employee_id, e.contract_hours_per_week
    having sum(w.h) > e.contract_hours_per_week
  ),
  ordered as (
    select w.employee_id, w.day, w.r,
           lag(w.r) over (partition by w.employee_id order by lower(w.r)) as prev
    from wk w join people p on p.employee_id = w.employee_id
  ),
  rest as (
    select o.employee_id, o.day, 'rest'::text,
           'Only ' || private.fmt_hours(extract(epoch from (lower(o.r) - upper(o.prev)))::numeric / 3600)
             || ' rest after the shift ending ' || to_char(upper(o.prev), 'HH24:MI')
             || ' (11h recommended)'
    from ordered o
    where o.prev is not null
      and o.day >= ws
      and lower(o.r) - upper(o.prev) < interval '11 hours'
  ),
  holiday as (
    select m.employee_id, m.day, 'holiday'::text, 'Public holiday: ' || h.name
    from mine m
    join public.company_holidays h on h.company_id = m.company_id and h.day = m.day
  ),
  conflict as (
    select distinct on (m.id) m.employee_id, m.day, 'conflict'::text,
           case when r.status = 'approved'
                then 'On time off that day (' || lt.name || ')'
                else 'Asked for time off that day (' || lt.name || ', waiting for a decision)'
           end
    from mine m
    join public.leave_requests r
      on r.employee_id = m.employee_id
     and r.status in ('approved', 'pending')
     and m.day between r.start_date and r.end_date
    join public.leave_types lt on lt.id = r.leave_type_id
    order by m.id, (r.status = 'approved') desc
  )
  select * from (
    select * from hours
    union all select * from rest
    union all select * from holiday
    union all select * from conflict
  ) all_warnings
  order by all_warnings.day nulls first, all_warnings.employee_id, all_warnings.kind;
end;
$$;

-- ---------- 12. Default shift types ---------------------------------------------
-- The schedule page offers this when a company has no shift types yet.
-- Returns how many were created (0 when the company already has some).
create or replace function public.create_default_templates()
returns int
language plpgsql security definer set search_path = ''
as $$
declare
  me public.employees;
  n  int;
begin
  select * into me from public.employees e
  where e.user_id = (select auth.uid()) and e.status = 'active';
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if me.role = 'employee' then
    raise exception 'Only owners, HR and managers manage shift types.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.shift_templates where company_id = me.company_id) then
    return 0;
  end if;

  insert into public.shift_templates (company_id, name, start_time, end_time, color)
  values (me.company_id, 'Morning', '08:00', '16:00', 'morning'),
         (me.company_id, 'Evening', '16:00', '24:00', 'evening'),
         (me.company_id, 'Night',   '00:00', '08:00', 'night')
  on conflict (company_id, lower(name)) do nothing;   -- two clicks at once
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function public.publish_week(uuid, date)           from public, anon;
revoke execute on function public.unpublish_week(uuid, date)         from public, anon;
revoke execute on function public.copy_week(uuid, date, date)        from public, anon;
revoke execute on function public.schedule_warnings(uuid, date)      from public, anon;
revoke execute on function public.create_default_templates()         from public, anon;
grant  execute on function public.publish_week(uuid, date)           to authenticated;
grant  execute on function public.unpublish_week(uuid, date)         to authenticated;
grant  execute on function public.copy_week(uuid, date, date)        to authenticated;
grant  execute on function public.schedule_warnings(uuid, date)      to authenticated;
grant  execute on function public.create_default_templates()         to authenticated;
