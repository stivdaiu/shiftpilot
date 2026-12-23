-- =====================================================================
-- ShiftPilot · Step 7 · Time off: leave types, public holidays,
-- requests, balances and approvals
-- =====================================================================
-- Rule: the browser never writes leave requests directly.
-- Everything goes through the functions below, which check the dates,
-- the balance and who is allowed to do what.

-- ---------- 1. Types ------------------------------------------------
create type public.leave_status as enum ('pending', 'approved', 'rejected', 'cancelled');

-- ---------- 2. Leave types (per company) ------------------------------
-- e.g. "Annual leave" uses holiday days, "Sick leave" does not.
create table public.leave_types (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references public.companies (id) on delete cascade,
  name             text not null check (char_length(name) between 2 and 50),
  uses_balance     boolean not null default false,   -- true = counts against holiday days
  is_active        boolean not null default true,
  sort_order       smallint not null default 0,
  created_at       timestamptz not null default now(),
  unique (company_id, name),
  unique (id, company_id)
);

-- ---------- 3. Public holidays ---------------------------------------
-- A shared list per country (we fill Albania below) ...
create table public.holiday_templates (
  country_code char(2) not null,
  day          date    not null,
  name         text    not null,
  primary key (country_code, day)
);

-- ... copied into each company, so HR can add or remove days
-- (e.g. when the government confirms the Bajram date).
create table public.company_holidays (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  day        date not null,
  name       text not null check (char_length(name) between 2 and 80),
  unique (company_id, day)
);

-- ---------- 4. Leave requests ----------------------------------------
-- lets requests point to (employee, company) together, like teams do
alter table public.employees add constraint employees_id_company_key unique (id, company_id);

create table public.leave_requests (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  employee_id   uuid not null,
  leave_type_id uuid not null,
  start_date    date not null,
  end_date      date not null,
  days          int  not null check (days > 0),     -- working days, calculated by the database
  note          text check (char_length(note) <= 500),
  status        public.leave_status not null default 'pending',
  decided_by    uuid references public.employees (id) on delete set null,
  decided_at    timestamptz,
  decision_note text check (char_length(decision_note) <= 500),
  created_at    timestamptz not null default now(),
  check (end_date >= start_date),
  check (extract(year from start_date) = extract(year from end_date)),  -- one year per request
  foreign key (employee_id, company_id)   references public.employees (id, company_id) on delete cascade,
  foreign key (leave_type_id, company_id) references public.leave_types (id, company_id)
);

create index leave_requests_company_dates_idx on public.leave_requests (company_id, start_date, end_date);
create index leave_requests_employee_idx      on public.leave_requests (employee_id, start_date);
create index leave_requests_pending_idx       on public.leave_requests (company_id) where status = 'pending';
create index company_holidays_company_day_idx on public.company_holidays (company_id, day);

-- ---------- 5. Albania public holidays 2026–2027 ---------------------
-- Includes the Monday "day off in lieu" when a holiday falls on a weekend.
-- Bajram dates depend on the moon and are confirmed by the government each year.
insert into public.holiday_templates (country_code, day, name) values
  ('AL', '2026-01-01', 'New Year''s Day'),
  ('AL', '2026-01-02', 'New Year Holiday'),
  ('AL', '2026-03-14', 'Summer Day'),
  ('AL', '2026-03-16', 'Summer Day (day off)'),
  ('AL', '2026-03-20', 'Eid al-Fitr (Bajrami i Madh)'),
  ('AL', '2026-03-22', 'Nevruz Day'),
  ('AL', '2026-03-23', 'Nevruz Day (day off)'),
  ('AL', '2026-04-05', 'Catholic Easter'),
  ('AL', '2026-04-06', 'Catholic Easter (day off)'),
  ('AL', '2026-04-12', 'Orthodox Easter'),
  ('AL', '2026-04-13', 'Orthodox Easter (day off)'),
  ('AL', '2026-05-01', 'International Workers'' Day'),
  ('AL', '2026-05-27', 'Eid al-Adha (Kurban Bajrami)'),
  ('AL', '2026-09-05', 'Mother Teresa Day'),
  ('AL', '2026-09-07', 'Mother Teresa Day (day off)'),
  ('AL', '2026-11-22', 'Alphabet Day'),
  ('AL', '2026-11-23', 'Alphabet Day (day off)'),
  ('AL', '2026-11-28', 'Independence Day'),
  ('AL', '2026-11-29', 'Liberation Day'),
  ('AL', '2026-11-30', 'Independence Day (day off)'),
  ('AL', '2026-12-01', 'Liberation Day (day off)'),
  ('AL', '2026-12-08', 'National Youth Day'),
  ('AL', '2026-12-25', 'Christmas Day'),
  ('AL', '2027-01-01', 'New Year''s Day'),
  ('AL', '2027-01-02', 'New Year Holiday'),
  ('AL', '2027-01-04', 'New Year Holiday (day off)'),
  ('AL', '2027-03-10', 'Eid al-Fitr (Bajrami i Madh)'),
  ('AL', '2027-03-14', 'Summer Day'),
  ('AL', '2027-03-15', 'Summer Day (day off)'),
  ('AL', '2027-03-22', 'Nevruz Day'),
  ('AL', '2027-03-28', 'Catholic Easter'),
  ('AL', '2027-03-29', 'Catholic Easter (day off)'),
  ('AL', '2027-05-01', 'International Workers'' Day'),
  ('AL', '2027-05-02', 'Orthodox Easter'),
  ('AL', '2027-05-03', 'Orthodox Easter (day off)'),
  ('AL', '2027-05-04', 'International Workers'' Day (day off)'),
  ('AL', '2027-05-16', 'Eid al-Adha (Kurban Bajrami)'),
  ('AL', '2027-05-17', 'Eid al-Adha (day off)'),
  ('AL', '2027-09-05', 'Mother Teresa Day'),
  ('AL', '2027-09-06', 'Mother Teresa Day (day off)'),
  ('AL', '2027-11-22', 'Alphabet Day'),
  ('AL', '2027-11-28', 'Independence Day'),
  ('AL', '2027-11-29', 'Liberation Day'),
  ('AL', '2027-11-30', 'Independence Day (day off)'),
  ('AL', '2027-12-08', 'National Youth Day'),
  ('AL', '2027-12-25', 'Christmas Day'),
  ('AL', '2027-12-27', 'Christmas Day (day off)');

-- ---------- 6. New companies get default leave types and holidays -----
create or replace function private.setup_company_time_off()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.leave_types (company_id, name, uses_balance, sort_order) values
      (new.id, 'Annual leave', true,  1),
      (new.id, 'Sick leave',   false, 2),
      (new.id, 'Unpaid leave', false, 3);
  end if;

  -- copy the country's holidays from today onwards (skip days already there)
  insert into public.company_holidays (company_id, day, name)
  select new.id, t.day, t.name
  from public.holiday_templates t
  where t.country_code = new.country_code
    and t.day >= (now() at time zone new.timezone)::date
  on conflict (company_id, day) do nothing;

  return new;
end;
$$;

create trigger companies_setup_time_off
  after insert or update of country_code on public.companies
  for each row execute function private.setup_company_time_off();

-- companies created before this step
insert into public.leave_types (company_id, name, uses_balance, sort_order)
select c.id, v.name, v.uses_balance, v.sort_order
from public.companies c
cross join (values ('Annual leave', true, 1), ('Sick leave', false, 2), ('Unpaid leave', false, 3))
  as v(name, uses_balance, sort_order)
on conflict (company_id, name) do nothing;

insert into public.company_holidays (company_id, day, name)
select c.id, t.day, t.name
from public.companies c
join public.holiday_templates t on t.country_code = c.country_code
on conflict (company_id, day) do nothing;

-- ---------- 7. Helpers ------------------------------------------------

-- Today's date in the company's time zone.
create or replace function private.company_today(company uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select (now() at time zone c.timezone)::date from public.companies c where c.id = company
$$;

-- Working days between two dates: only the company's working weekdays,
-- and not public holidays.
create or replace function private.working_days(company uuid, from_day date, to_day date)
returns int
language sql stable security definer set search_path = ''
as $$
  select count(*)::int
  from generate_series(from_day, to_day, interval '1 day') as g(d)
  join public.companies c on c.id = company
  where extract(isodow from g.d)::smallint = any (c.working_days)
    and not exists (
      select 1 from public.company_holidays h
      where h.company_id = company and h.day = g.d::date
    )
$$;

-- Can the logged-in user see / approve this employee's time off?
--   owner/HR -> anyone in the company
--   manager  -> people in their team
--   everyone -> themselves (see only, never approve their own)
create or replace function private.can_see_employee(target uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.employees me
    join public.employees t on t.id = target and t.company_id = me.company_id
    where me.user_id = (select auth.uid()) and me.status = 'active'
      and (me.role in ('owner', 'hr')
           or me.id = t.id
           or (me.role = 'manager' and me.team_id is not null and me.team_id = t.team_id))
  )
$$;

create or replace function private.my_employee_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from public.employees where user_id = (select auth.uid()) and status = 'active'
$$;

grant execute on function private.company_today(uuid)           to authenticated;
grant execute on function private.working_days(uuid, date, date) to authenticated;
grant execute on function private.can_see_employee(uuid)        to authenticated;
grant execute on function private.my_employee_id()              to authenticated;

-- ---------- 8. Balance ------------------------------------------------
-- Holiday days for one year:
--   entitlement = employee's days (or company default),
--                 reduced if they started during that year
--   used        = approved requests that use the balance
--   pending     = requests waiting for approval
--   remaining   = entitlement - used - pending
create or replace function public.leave_balance(target uuid default null, for_year int default null)
returns table (year int, entitlement int, used int, pending int, remaining int)
language plpgsql stable security definer set search_path = ''
as $$
declare
  emp    public.employees;
  comp   public.companies;
  y      int;
  full_days int;
  ent    int;
  u      int;
  p      int;
begin
  target := coalesce(target, private.my_employee_id());
  if target is null or not private.can_see_employee(target) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select * into emp  from public.employees where id = target;
  select * into comp from public.companies where id = emp.company_id;
  y := coalesce(for_year, extract(year from private.company_today(comp.id))::int);

  full_days := coalesce(emp.annual_leave_days, comp.annual_leave_days);
  if emp.start_date is not null and extract(year from emp.start_date) > y then
    ent := 0;                                     -- not started yet
  elsif emp.start_date is not null and extract(year from emp.start_date) = y then
    -- started during the year: share of the year that is left, rounded
    ent := round(full_days * ((make_date(y, 12, 31) - emp.start_date + 1)::numeric
                              / (make_date(y, 12, 31) - make_date(y, 1, 1) + 1)));
  else
    ent := full_days;
  end if;

  select coalesce(sum(r.days) filter (where r.status = 'approved'), 0),
         coalesce(sum(r.days) filter (where r.status = 'pending'), 0)
  into u, p
  from public.leave_requests r
  join public.leave_types lt on lt.id = r.leave_type_id
  where r.employee_id = target
    and lt.uses_balance
    and extract(year from r.start_date) = y;

  return query select y, ent, u, p, ent - u - p;
end;
$$;

-- How many working days would a request use? (for the form preview)
create or replace function public.count_leave_days(from_day date, to_day date)
returns int
language plpgsql stable security definer set search_path = ''
as $$
declare comp uuid := private.my_company_id();
begin
  if comp is null then raise exception 'Not allowed' using errcode = '42501'; end if;
  if to_day < from_day then return 0; end if;
  return private.working_days(comp, from_day, to_day);
end;
$$;

-- ---------- 9. Request, cancel, decide --------------------------------

-- Employee asks for time off. Returns the new request id.
create or replace function public.request_leave(
  leave_type uuid, from_day date, to_day date, request_note text default null
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  me       public.employees;
  lt       public.leave_types;
  n_days   int;
  left_days int;
  new_id   uuid;
begin
  -- lock my row so two requests at the same time can't both pass the balance check
  select * into me from public.employees
  where user_id = (select auth.uid()) and status = 'active'
  for update;
  if me.id is null then raise exception 'Not allowed' using errcode = '42501'; end if;

  select * into lt from public.leave_types
  where id = leave_type and company_id = me.company_id and is_active;
  if lt.id is null then raise exception 'Choose a type of leave' using errcode = 'P0001'; end if;

  if from_day is null or to_day is null or to_day < from_day then
    raise exception 'The end date must be on or after the start date' using errcode = 'P0001';
  end if;
  if extract(year from from_day) <> extract(year from to_day) then
    raise exception 'Split requests that cross New Year into two' using errcode = 'P0001';
  end if;
  if from_day < private.company_today(me.company_id) and lt.uses_balance then
    raise exception 'Holiday must start today or later' using errcode = 'P0001';
  end if;
  if to_day - from_day > 60 then
    raise exception 'A request can be at most 2 months long' using errcode = 'P0001';
  end if;

  n_days := private.working_days(me.company_id, from_day, to_day);
  if n_days = 0 then
    raise exception 'These dates are all days off or public holidays' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.leave_requests r
    where r.employee_id = me.id and r.status in ('pending', 'approved')
      and r.start_date <= to_day and r.end_date >= from_day
  ) then
    raise exception 'You already have time off on some of these days' using errcode = 'P0001';
  end if;

  if lt.uses_balance then
    select remaining into left_days
    from public.leave_balance(me.id, extract(year from from_day)::int);
    if n_days > left_days then
      raise exception 'Not enough holiday days: you need %, you have % left', n_days, left_days
        using errcode = 'P0001';
    end if;
  end if;

  insert into public.leave_requests (company_id, employee_id, leave_type_id, start_date, end_date, days, note)
  values (me.company_id, me.id, lt.id, from_day, to_day, n_days, nullif(trim(request_note), ''))
  returning id into new_id;

  return new_id;
end;
$$;

-- Employee cancels their own request (pending, or approved but not started).
create or replace function public.cancel_leave(request uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare r public.leave_requests;
begin
  select * into r from public.leave_requests
  where id = request and employee_id = private.my_employee_id()
  for update;
  if r.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;

  if r.status = 'pending'
     or (r.status = 'approved' and r.start_date > private.company_today(r.company_id)) then
    update public.leave_requests set status = 'cancelled' where id = r.id;
  else
    raise exception 'This request can no longer be cancelled' using errcode = 'P0001';
  end if;
end;
$$;

-- Manager / HR / owner approves or rejects. Nobody approves their own.
create or replace function public.decide_leave(request uuid, approve boolean, reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r   public.leave_requests;
  me  uuid := private.my_employee_id();
begin
  select * into r from public.leave_requests where id = request for update;
  if r.id is null or not private.can_see_employee(r.employee_id) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if r.employee_id = me then
    raise exception 'You can''t approve your own request' using errcode = '42501';
  end if;
  if private.my_role() not in ('owner', 'hr', 'manager') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'This request was already %', r.status using errcode = 'P0001';
  end if;

  update public.leave_requests
  set status = case when approve then 'approved'::public.leave_status else 'rejected'::public.leave_status end,
      decided_by = me,
      decided_at = now(),
      decision_note = nullif(trim(reason), '')
  where id = r.id;
end;
$$;

-- ---------- 10. Security ---------------------------------------------
alter table public.leave_types       enable row level security;
alter table public.holiday_templates enable row level security;
alter table public.company_holidays  enable row level security;
alter table public.leave_requests    enable row level security;

-- Leave types: everyone in the company sees them; owner/HR manage them.
create policy "Members view leave types" on public.leave_types for select to authenticated
  using (company_id = (select private.my_company_id()));
create policy "Owner and HR add leave types" on public.leave_types for insert to authenticated
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));
create policy "Owner and HR edit leave types" on public.leave_types for update to authenticated
  using      (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

-- Holiday templates: read-only reference list.
create policy "Anyone logged in can read holiday templates" on public.holiday_templates
  for select to authenticated using (true);

-- Company holidays: everyone in the company sees them; owner/HR manage them.
create policy "Members view holidays" on public.company_holidays for select to authenticated
  using (company_id = (select private.my_company_id()));
create policy "Owner and HR add holidays" on public.company_holidays for insert to authenticated
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));
create policy "Owner and HR edit holidays" on public.company_holidays for update to authenticated
  using      (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));
create policy "Owner and HR delete holidays" on public.company_holidays for delete to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

-- Leave requests: read-only from the browser; who sees what follows the roles.
create policy "View leave requests by role" on public.leave_requests for select to authenticated
  using (company_id = (select private.my_company_id()) and private.can_see_employee(employee_id));

revoke insert, update, delete on public.leave_requests    from authenticated, anon;
revoke insert, update, delete on public.holiday_templates from authenticated, anon;
revoke delete on public.leave_types from authenticated, anon;  -- deactivate instead (old requests use them)
revoke all on public.leave_requests, public.leave_types, public.company_holidays, public.holiday_templates from anon;

-- The functions: logged-in users only.
revoke execute on function public.leave_balance(uuid, int)               from public, anon;
revoke execute on function public.count_leave_days(date, date)           from public, anon;
revoke execute on function public.request_leave(uuid, date, date, text)  from public, anon;
revoke execute on function public.cancel_leave(uuid)                     from public, anon;
revoke execute on function public.decide_leave(uuid, boolean, text)      from public, anon;
grant  execute on function public.leave_balance(uuid, int)               to authenticated;
grant  execute on function public.count_leave_days(date, date)           to authenticated;
grant  execute on function public.request_leave(uuid, date, date, text)  to authenticated;
grant  execute on function public.cancel_leave(uuid)                     to authenticated;
grant  execute on function public.decide_leave(uuid, boolean, text)      to authenticated;