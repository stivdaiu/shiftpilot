-- =====================================================================
-- ShiftPilot · Step 15c · Teams and roles
-- =====================================================================
-- Sign-up is unchanged: a new company starts with no teams. Owner/HR add teams later.
--
--   Owner, HR -> company-wide: never in a team (they see and decide for every team)
--   Manager   -> exactly one team, and a team has at most one manager
--   Employee  -> one team, or none
--
-- Plus a company switch: "Team managers can approve their team's time off" (on by default).
-- When it's off, managers still see their team, but only HR and the owner decide.

-- ---------- 0. Check today's data first ------------------------------------
do $$
declare
  problem text;
begin
  select string_agg(format('%s (%s)', t.name, names), '; ') into problem
  from (
    select team_id, string_agg(full_name, ', ' order by full_name) as names
    from public.employees
    where role = 'manager' and status <> 'inactive' and team_id is not null
    group by team_id having count(*) > 1
  ) d join public.teams t on t.id = d.team_id;
  if problem is not null then
    raise exception 'These teams have more than one manager: %. Make all but one an employee, then run this again.', problem;
  end if;

  select string_agg(full_name, ', ') into problem
  from public.employees
  where role = 'manager' and status <> 'inactive' and team_id is null;
  if problem is not null then
    raise exception 'These managers have no team: %. Give each one a team (or make them an employee), then run this again.', problem;
  end if;

  select string_agg(distinct t.name, ', ') into problem
  from public.teams t
  join public.teams o on o.company_id = t.company_id and o.id <> t.id
                      and lower(btrim(o.name)) = lower(btrim(t.name));
  if problem is not null then
    raise exception 'Some teams have the same name: %. Move people into one of them and delete the other, then run this again.', problem;
  end if;
end;
$$;

-- ---------- 1. Owner and HR are company-wide --------------------------------
update public.employees set team_id = null where role in ('owner', 'hr') and team_id is not null;

-- ---------- 2. Rules for people and teams ------------------------------------
create or replace function private.check_employee_team()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  other text;
  team  text;
begin
  if new.role in ('owner', 'hr') then
    new.team_id := null;
    return new;
  end if;

  if new.role = 'manager' and new.status <> 'inactive' then
    if new.team_id is null then
      raise exception 'A manager needs a team. Choose the team they manage.' using errcode = 'P0001';
    end if;
    select e.full_name, t.name into other, team
    from public.employees e join public.teams t on t.id = e.team_id
    where e.team_id = new.team_id and e.role = 'manager' and e.status <> 'inactive' and e.id <> new.id
    limit 1;
    if other is not null then
      raise exception '% already has a manager (%). Change their role first.', team, other using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists employees_check_team on public.employees;
create trigger employees_check_team
  before insert or update of role, team_id, status on public.employees
  for each row execute function private.check_employee_team();

create unique index if not exists employees_one_manager_per_team
  on public.employees (team_id) where role = 'manager' and status <> 'inactive';

create unique index if not exists teams_company_name_ci on public.teams (company_id, lower(name));

create or replace function private.check_team()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if exists (select 1 from public.employees where team_id = old.id and status <> 'inactive') then
      raise exception 'This team still has people. Move them to another team first.' using errcode = 'P0001';
    end if;
    return old;
  end if;
  new.name := btrim(regexp_replace(new.name, '\s+', ' ', 'g'));
  if new.name = '' then raise exception 'Enter a team name.' using errcode = 'P0001'; end if;
  return new;
end;
$$;

drop trigger if exists teams_check on public.teams;
create trigger teams_check
  before insert or update or delete on public.teams
  for each row execute function private.check_team();

-- ---------- 3. The "managers can approve" switch -----------------------------
alter table public.companies add column if not exists managers_can_approve boolean not null default true;

create or replace function private.check_decider()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.status is distinct from old.status
     and new.status in ('approved', 'rejected')
     and not coalesce(new.decided_by_ai, false)
     and (select auth.uid()) is not null
     and private.my_role() = 'manager'
     and not (select managers_can_approve from public.companies where id = new.company_id) then
    raise exception 'In this company, only HR and the owner decide time off.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists leave_requests_check_decider on public.leave_requests;
create trigger leave_requests_check_decider
  before update of status on public.leave_requests
  for each row execute function private.check_decider();

create or replace function private.notify_approvers(r public.leave_requests, what text, head text, detail text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  team     uuid;
  managers boolean;
  approver uuid;
begin
  select team_id into team from public.employees where id = r.employee_id;
  select managers_can_approve into managers from public.companies where id = r.company_id;
  for approver in
    select e.id from public.employees e
    where e.company_id = r.company_id
      and e.status = 'active'
      and e.id <> r.employee_id
      and (e.role in ('owner', 'hr')
           or (managers and e.role = 'manager' and team is not null and e.team_id = team))
  loop
    perform private.notify(r.company_id, approver, what, head, detail, '/time-off/approvals', r.id);
  end loop;
end;
$$;

-- ---------- 4. Calendar and balances also return the role ---------------------
drop function if exists public.team_calendar(date, date);
create function public.team_calendar(from_day date, to_day date)
returns table (
  employee_id uuid, full_name text, team_name text, role public.app_role,
  request_id uuid, start_date date, end_date date, status public.leave_status, leave_type text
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
    select e.id, e.full_name, t.name as team_name, e.role,
           private.can_see_employee(e.id) as full_detail
    from public.employees e
    left join public.teams t on t.id = e.team_id
    where e.company_id = me.company_id
      and e.status = 'active'
      and (
        me.role in ('owner', 'hr')
        or e.id = me.id
        or (me.team_id is not null and e.team_id = me.team_id)
        or e.role = 'owner'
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
  select p.id, p.full_name, p.team_name, p.role,
         l.id, l.start_date, l.end_date, l.status,
         case when p.full_detail then l.type_name end
  from people p
  left join leave l
    on l.employee_id = p.id
   and (p.full_detail or l.status = 'approved')
  order by p.team_name nulls first, (p.role = 'manager') desc, p.full_name, l.start_date;
end;
$$;

revoke execute on function public.team_calendar(date, date) from public, anon;
grant  execute on function public.team_calendar(date, date) to authenticated;

drop function if exists public.team_balances(int);
create function public.team_balances(for_year int default null)
returns table (employee_id uuid, full_name text, team_name text, role public.app_role,
               entitlement int, used int, pending int, remaining int)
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
  select e.id, e.full_name, t.name, e.role, b.entitlement, b.used, b.pending, b.remaining
  from public.employees e
  left join public.teams t on t.id = e.team_id
  cross join lateral public.leave_balance(e.id, for_year) b
  where e.company_id = me.company_id
    and e.status = 'active'
    and e.role <> 'owner'
    and (me.role in ('owner', 'hr') or (me.team_id is not null and e.team_id = me.team_id))
  order by e.full_name;
end;
$$;

revoke execute on function public.team_balances(int) from public, anon;
grant  execute on function public.team_balances(int) to authenticated;

-- ---------- 5. Teams with their manager and size (Team page) ------------------
create or replace function public.team_overview()
returns table (team_id uuid, name text, manager_id uuid, manager_name text, members int)
language sql stable security definer set search_path = ''
as $$
  select t.id, t.name, m.id, m.full_name,
         (select count(*)::int from public.employees e where e.team_id = t.id and e.status <> 'inactive')
  from public.teams t
  left join public.employees m
    on m.team_id = t.id and m.role = 'manager' and m.status <> 'inactive'
  where t.company_id = (select private.my_company_id())
  order by t.name;
$$;

revoke execute on function public.team_overview() from public, anon;
grant  execute on function public.team_overview() to authenticated;