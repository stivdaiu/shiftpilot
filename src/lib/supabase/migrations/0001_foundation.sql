-- =====================================================================
-- ShiftPilot · Step 2 · Foundation: companies, teams, employees + RLS
-- =====================================================================

-- ---------- 1. Types ------------------------------------------------
create type public.app_role as enum ('owner', 'hr', 'manager', 'employee');
create type public.employee_status as enum ('invited', 'active', 'inactive');

-- ---------- 2. Tables -----------------------------------------------

-- One row per business that signs up.
create table public.companies (
  id                uuid primary key default gen_random_uuid(),
  name              text not null check (char_length(name) between 2 and 100),
  country_code      char(2) not null default 'AL',
  timezone          text not null default 'Europe/Tirane',
  annual_leave_days int  not null default 20 check (annual_leave_days between 0 and 60),
  created_at        timestamptz not null default now()
);

-- Teams or locations inside a company (e.g. "Kitchen", "Restaurant Blloku").
create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 100),
  created_at timestamptz not null default now(),
  unique (company_id, name),
  unique (id, company_id)            -- lets employees reference (team, company) together
);

-- Everyone in a company: owner, HR, managers and staff.
-- HR creates the row first (status 'invited', user_id empty).
-- When the person accepts the invite, user_id is filled and status becomes 'active'.
create table public.employees (
  id                      uuid primary key default gen_random_uuid(),
  company_id              uuid not null references public.companies (id) on delete cascade,
  user_id                 uuid unique references auth.users (id) on delete set null,
  team_id                 uuid,
  full_name               text not null check (char_length(full_name) between 2 and 100),
  email                   text not null check (email = lower(email)),
  phone                   text,
  job_title               text,
  role                    public.app_role not null default 'employee',
  status                  public.employee_status not null default 'invited',
  contract_hours_per_week numeric(4, 1) not null default 40 check (contract_hours_per_week between 0 and 80),
  annual_leave_days       int check (annual_leave_days between 0 and 60),  -- null = use company default
  start_date              date,
  created_at              timestamptz not null default now(),
  unique (company_id, email),
  -- the team must belong to the SAME company as the employee
  foreign key (team_id, company_id) references public.teams (id, company_id) on delete set null (team_id)
);

create index employees_company_id_idx on public.employees (company_id);
create index employees_team_id_idx    on public.employees (team_id);
create index teams_company_id_idx     on public.teams (company_id);

-- ---------- 3. Helper functions -------------------------------------
-- They answer "who is the logged-in user?" for the security rules.
-- They live in a private schema, so they can't be called through the public API.
-- SECURITY DEFINER lets them read employees without triggering RLS again (no infinite loop).

create schema if not exists private;
grant usage on schema private to authenticated;

create or replace function private.my_company_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select company_id from public.employees
  where user_id = (select auth.uid()) and status = 'active'
$$;

create or replace function private.my_role()
returns public.app_role
language sql stable security definer set search_path = ''
as $$
  select role from public.employees
  where user_id = (select auth.uid()) and status = 'active'
$$;

create or replace function private.my_team_id()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select team_id from public.employees
  where user_id = (select auth.uid()) and status = 'active'
$$;

grant execute on function private.my_company_id() to authenticated;
grant execute on function private.my_role()       to authenticated;
grant execute on function private.my_team_id()    to authenticated;

-- ---------- 4. Row-Level Security ----------------------------------
alter table public.companies enable row level security;
alter table public.teams     enable row level security;
alter table public.employees enable row level security;

-- Companies: members see their own company; only owner/HR can edit it.
create policy "Members can view their company"
  on public.companies for select to authenticated
  using (id = (select private.my_company_id()));

create policy "Owner and HR can update their company"
  on public.companies for update to authenticated
  using      (id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'))
  with check (id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

-- Teams: members see their company's teams; only owner/HR manage them.
create policy "Members can view their company's teams"
  on public.teams for select to authenticated
  using (company_id = (select private.my_company_id()));

create policy "Owner and HR can create teams"
  on public.teams for insert to authenticated
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

create policy "Owner and HR can update teams"
  on public.teams for update to authenticated
  using      (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'))
  with check (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

create policy "Owner and HR can delete teams"
  on public.teams for delete to authenticated
  using (company_id = (select private.my_company_id()) and (select private.my_role()) in ('owner', 'hr'));

-- Employees:
--   owner / HR  -> everyone in the company
--   manager     -> their own team + themselves
--   employee    -> only themselves
create policy "View employees by role"
  on public.employees for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      (select private.my_role()) in ('owner', 'hr')
      or user_id = (select auth.uid())
      or ((select private.my_role()) = 'manager' and team_id = (select private.my_team_id()))
    )
  );

-- Only owner/HR add people. Only the owner can create another owner.
create policy "Owner and HR can add employees"
  on public.employees for insert to authenticated
  with check (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('owner', 'hr')
    and (role <> 'owner' or (select private.my_role()) = 'owner')
  );

-- Only owner/HR edit people. HR can't edit or create an owner.
create policy "Owner and HR can update employees"
  on public.employees for update to authenticated
  using (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('owner', 'hr')
    and (role <> 'owner' or (select private.my_role()) = 'owner')
  )
  with check (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('owner', 'hr')
    and (role <> 'owner' or (select private.my_role()) = 'owner')
  );

-- Owner/HR can remove people who are not owners (prefer status 'inactive' to keep history).
create policy "Owner and HR can delete employees"
  on public.employees for delete to authenticated
  using (
    company_id = (select private.my_company_id())
    and (select private.my_role()) in ('owner', 'hr')
    and role <> 'owner'
  );

-- ---------- 5. Company signup ---------------------------------------
-- Creates the company AND makes the logged-in user its owner, in one transaction.
-- This is the only way to create a company (there's no insert policy on companies).
create or replace function public.create_company(company_name text, owner_name text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid            uuid := auth.uid();
  new_company_id uuid;
  user_email     text;
begin
  if uid is null then
    raise exception 'You must be logged in to create a company';
  end if;

  if exists (select 1 from public.employees where user_id = uid) then
    raise exception 'You already belong to a company';
  end if;

  select lower(email) into user_email from auth.users where id = uid;

  insert into public.companies (name)
  values (trim(company_name))
  returning id into new_company_id;

  insert into public.employees (company_id, user_id, full_name, email, role, status)
  values (new_company_id, uid, trim(owner_name), user_email, 'owner', 'active');

  return new_company_id;
end;
$$;

revoke execute on function public.create_company(text, text) from public, anon;
grant  execute on function public.create_company(text, text) to authenticated;