-- =====================================================================
-- ShiftPilot · Step 6 · Team and invite links
-- =====================================================================

-- ---------- 1. Invite columns ---------------------------------------
-- We never store the invite link itself, only a fingerprint (SHA-256 hash) of it.
-- If someone read the database, they still couldn't use the links.
alter table public.employees
  add column invite_token_hash text unique,
  add column invite_expires_at timestamptz;

create or replace function private.hash_token(token text)
returns text
language sql immutable set search_path = ''
as $$
  select encode(sha256(convert_to(token, 'UTF8')), 'hex')
$$;

-- ---------- 2. Column-level protection ------------------------------
-- RLS decides WHICH rows HR can change. These grants decide WHICH COLUMNS.
-- HR can never set user_id (who the login belongs to), company_id, status on insert,
-- or the invite fields directly. Only the functions below can.
revoke insert, update on public.employees from authenticated, anon;

grant insert (company_id, full_name, email, phone, job_title, role, team_id,
              contract_hours_per_week, annual_leave_days, start_date)
  on public.employees to authenticated;

grant update (full_name, email, phone, job_title, role, team_id, status,
              contract_hours_per_week, annual_leave_days, start_date)
  on public.employees to authenticated;

-- ---------- 3. Create an invite link (owner / HR) --------------------
-- Makes a new random link for an invited person, valid for 7 days.
-- Creating a new link cancels the old one.
create or replace function public.create_invite(target_employee uuid)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  emp   public.employees;
  token text;
begin
  select * into emp from public.employees where id = target_employee;

  if emp.id is null
     or emp.company_id is distinct from private.my_company_id()
     or private.my_role() not in ('owner', 'hr') then
    raise exception 'You can''t invite this person';
  end if;

  if emp.status <> 'invited' then
    raise exception 'This person has already joined';
  end if;

  -- 2 random UUIDs = 244 random bits. Practically impossible to guess.
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  update public.employees
  set invite_token_hash = private.hash_token(token),
      invite_expires_at = now() + interval '7 days'
  where id = emp.id;

  return token;
end;
$$;

-- ---------- 4. Look at an invite (anyone with the link) -------------
-- Shows who the invite is for, so the invite page can greet them.
create or replace function public.get_invite(token text)
returns table (company_name text, full_name text, email text)
language sql stable security definer set search_path = ''
as $$
  select c.name, e.full_name, e.email
  from public.employees e
  join public.companies c on c.id = e.company_id
  where e.invite_token_hash = private.hash_token(token)
    and e.status = 'invited'
    and e.invite_expires_at > now()
$$;

-- ---------- 5. Accept an invite (the logged-in invited person) ------
-- Links the person's login to their employee row and makes them active.
-- The login email must match the email HR entered.
create or replace function public.accept_invite(token text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  uid        uuid := auth.uid();
  emp        public.employees;
  user_email text;
begin
  if uid is null then
    raise exception 'Log in to accept this invite';
  end if;

  select * into emp from public.employees
  where invite_token_hash = private.hash_token(token)
    and status = 'invited'
    and invite_expires_at > now()
  for update;

  if emp.id is null then
    raise exception 'This invite link is invalid or has expired. Ask your manager for a new one.';
  end if;

  select lower(email) into user_email from auth.users where id = uid;
  if user_email is distinct from emp.email then
    raise exception 'This invite is for %. Log in with that email to accept it.', emp.email;
  end if;

  if exists (select 1 from public.employees where user_id = uid) then
    raise exception 'Your account already belongs to a company';
  end if;

  update public.employees
  set user_id = uid,
      status = 'active',
      invite_token_hash = null,
      invite_expires_at = null
  where id = emp.id;

  return emp.company_id;
end;
$$;

revoke execute on function public.create_invite(uuid) from public, anon;
revoke execute on function public.get_invite(text)    from public;
revoke execute on function public.accept_invite(text) from public, anon;
grant  execute on function public.create_invite(uuid) to authenticated;
grant  execute on function public.get_invite(text)    to anon, authenticated;
grant  execute on function public.accept_invite(text) to authenticated;