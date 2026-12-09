-- =====================================================================
-- ShiftPilot · Step 12 · AI approvals
-- =====================================================================
-- When HR turns it on, the AI decides time-off requests right away:
--   approve   -> only if every company rule passes (checked here, in the database)
--   reject    -> with a clear reason
--   escalate  -> a person decides (unclear, sensitive, or outside what the AI may decide)
-- Every AI decision is saved with its reason and the facts it saw,
-- and a manager/HR can reverse it.
--
-- Only the server can record AI decisions (it uses the secret "service_role" key).
-- Employees can't call those functions, so nobody can approve their own request.

-- ---------- 1. Settings (per company) ------------------------------------
alter table public.companies
  add column ai_approvals         boolean  not null default false,
  add column ai_max_days          smallint not null default 5  check (ai_max_days between 1 and 30),
  add column ai_min_notice_days   smallint not null default 3  check (ai_min_notice_days between 0 and 90),
  add column ai_max_team_off_pct  smallint not null default 34 check (ai_max_team_off_pct between 1 and 100),
  add column ai_guidelines        text check (char_length(ai_guidelines) <= 2000);

-- Which leave types the AI may decide (e.g. annual leave yes, sick leave no).
alter table public.leave_types add column ai_decides boolean not null default false;
update public.leave_types set ai_decides = true where uses_balance;

-- New companies: annual leave can be decided by the AI (it's still off until HR turns it on).
create or replace function private.setup_company_time_off()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.leave_types (company_id, name, uses_balance, sort_order, ai_decides) values
      (new.id, 'Annual leave', true,  1, true),
      (new.id, 'Sick leave',   false, 2, false),
      (new.id, 'Unpaid leave', false, 3, false);
  end if;

  insert into public.company_holidays (company_id, day, name)
  select new.id, t.day, t.name
  from public.holiday_templates t
  where t.country_code = new.country_code
    and t.day >= (now() at time zone new.timezone)::date
  on conflict (company_id, day) do nothing;

  return new;
end;
$$;

-- ---------- 2. What the AI decided, on each request -------------------------
alter table public.leave_requests
  add column decided_by_ai boolean not null default false,
  add column ai_status     text check (ai_status in ('approved', 'rejected', 'escalated')),
  add column ai_reason     text check (char_length(ai_reason) <= 500),
  add column ai_model      text,
  add column ai_facts      jsonb,          -- the facts the AI saw (for audits); hidden from the browser
  add column ai_decided_at timestamptz;

-- The browser may read every column except ai_facts (it names teammates).
revoke select on public.leave_requests from authenticated;
grant select (id, company_id, employee_id, leave_type_id, start_date, end_date, days, note, status,
              decided_by, decided_at, decision_note, created_at,
              decided_by_ai, ai_status, ai_reason, ai_model, ai_decided_at)
  on public.leave_requests to authenticated;

-- ---------- 3. The facts about one request ----------------------------------
-- Everything the AI (and the rules) need, worked out by the database.
create or replace function private.leave_request_facts(request uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r      public.leave_requests;
  e      public.employees;
  c      public.companies;
  lt     public.leave_types;
  today  date;
  team_size int := 0;
  peak   int := 1;
  pct    int := 0;
  remaining int;
  team_overlaps jsonb;
begin
  select * into r  from public.leave_requests where id = request;
  if r.id is null then return null; end if;
  select * into e  from public.employees  where id = r.employee_id;
  select * into c  from public.companies  where id = r.company_id;
  select * into lt from public.leave_types where id = r.leave_type_id;
  today := private.company_today(c.id);

  if e.team_id is not null then
    select count(*) into team_size from public.employees
    where team_id = e.team_id and status = 'active';

    -- the most people from the team off on any one day of this request (this person included)
    select coalesce(max(n), 0) + 1 into peak
    from (
      select g.d, count(distinct o.employee_id) as n
      from generate_series(r.start_date, r.end_date, interval '1 day') g(d)
      join public.leave_requests o
        on o.start_date <= g.d::date and o.end_date >= g.d::date
       and o.status in ('approved', 'pending') and o.id <> r.id
      join public.employees oe on oe.id = o.employee_id and oe.team_id = e.team_id and oe.id <> e.id
      group by g.d
    ) per_day;

    pct := case when team_size > 0 then round(100.0 * peak / team_size) else 0 end;

    select coalesce(jsonb_agg(jsonb_build_object(
             'start_date', o.start_date, 'end_date', o.end_date, 'status', o.status) order by o.start_date), '[]'::jsonb)
    into team_overlaps
    from public.leave_requests o
    join public.employees oe on oe.id = o.employee_id and oe.team_id = e.team_id and oe.id <> e.id
    where o.status in ('approved', 'pending') and o.start_date <= r.end_date and o.end_date >= r.start_date;
  end if;

  -- holiday days left for that year (this request is already counted while it's waiting)
  if lt.uses_balance then
    select b.remaining into remaining
    from public.leave_balance_for(r.employee_id, extract(year from r.start_date)::int) b;
  end if;

  return jsonb_build_object(
    'request', jsonb_build_object(
      'leave_type', lt.name, 'uses_balance', lt.uses_balance,
      'start_date', r.start_date, 'end_date', r.end_date, 'working_days', r.days,
      'note', r.note, 'days_notice', r.start_date - today),
    'employee', jsonb_build_object('role', e.role, 'has_team', e.team_id is not null),
    'balance', jsonb_build_object('days_left_after_approval', remaining),
    'team', jsonb_build_object(
      'size', team_size, 'most_off_same_day_including_this', peak, 'percent_off', pct,
      'teammates_off_in_this_period', coalesce(team_overlaps, '[]'::jsonb)),
    'company_rules', jsonb_build_object(
      'ai_enabled', c.ai_approvals, 'ai_may_decide_this_type', lt.ai_decides,
      'max_days_ai_can_decide', c.ai_max_days, 'min_days_notice', c.ai_min_notice_days,
      'max_percent_of_team_off', c.ai_max_team_off_pct, 'guidelines', c.ai_guidelines),
    'checks', jsonb_build_object(
      'in_ai_scope', c.ai_approvals and lt.ai_decides and r.days <= c.ai_max_days and e.role <> 'owner',
      'notice_ok', (r.start_date - today) >= c.ai_min_notice_days,
      'team_coverage_ok', team_size = 0 or pct <= c.ai_max_team_off_pct,
      'balance_ok', remaining is null or remaining >= 0)
  );
end;
$$;

-- leave_balance() checks who is asking; the server (service_role) has no user,
-- so the facts use this internal copy that skips that check.
create or replace function public.leave_balance_for(target uuid, for_year int)
returns table (year int, entitlement int, used int, pending int, remaining int)
language plpgsql stable security definer set search_path = ''
as $$
declare
  emp public.employees; comp public.companies; full_days int; ent int; u int; p int;
begin
  select * into emp  from public.employees where id = target;
  select * into comp from public.companies where id = emp.company_id;
  full_days := coalesce(emp.annual_leave_days, comp.annual_leave_days);
  if emp.start_date is not null and extract(year from emp.start_date) > for_year then
    ent := 0;
  elsif emp.start_date is not null and extract(year from emp.start_date) = for_year then
    ent := round(full_days * ((make_date(for_year, 12, 31) - emp.start_date + 1)::numeric
                              / (make_date(for_year, 12, 31) - make_date(for_year, 1, 1) + 1)));
  else
    ent := full_days;
  end if;
  select coalesce(sum(r.days) filter (where r.status = 'approved'), 0),
         coalesce(sum(r.days) filter (where r.status = 'pending'), 0)
  into u, p
  from public.leave_requests r join public.leave_types lt on lt.id = r.leave_type_id
  where r.employee_id = target and lt.uses_balance and extract(year from r.start_date) = for_year;
  return query select for_year, ent, u, p, ent - u - p;
end;
$$;
revoke execute on function public.leave_balance_for(uuid, int) from public, anon, authenticated;

-- ---------- 4. Server-only functions ----------------------------------------
-- The facts for the AI. Server only.
create or replace function public.ai_leave_facts(request uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$ select private.leave_request_facts(request) $$;

-- Record the AI's decision. The database checks it again:
--   approve -> only if every rule passes, otherwise it becomes "escalated"
--   anything outside the AI's scope -> "escalated"
-- Returns the final status: approved, rejected or pending (= waiting for a person).
create or replace function public.apply_ai_decision(request uuid, decision text, reason text, model text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  r public.leave_requests;
  f jsonb;
  final text := decision;
  why text := left(nullif(trim(reason), ''), 500);
begin
  if decision not in ('approve', 'reject', 'escalate') then
    raise exception 'Unknown decision' using errcode = 'P0001';
  end if;

  select * into r from public.leave_requests where id = request for update;
  if r.id is null or r.status <> 'pending' or r.ai_status is not null then
    return coalesce(r.status::text, 'missing');      -- already decided: change nothing
  end if;

  f := private.leave_request_facts(request);

  if not (f->'checks'->>'in_ai_scope')::boolean then
    final := 'escalate';
    why := coalesce(why, 'Outside what the AI may decide.');
  elsif final = 'approve' and not (
        (f->'checks'->>'notice_ok')::boolean and (f->'checks'->>'team_coverage_ok')::boolean
        and (f->'checks'->>'balance_ok')::boolean) then
    final := 'escalate';
    why := 'The AI wanted to approve, but a company rule failed, so a person will check.';
  end if;

  if final = 'escalate' then
    update public.leave_requests
    set ai_status = 'escalated', ai_reason = why, ai_model = model, ai_facts = f, ai_decided_at = now()
    where id = request;
    return 'pending';
  end if;

  update public.leave_requests
  set status        = case when final = 'approve' then 'approved'::public.leave_status else 'rejected'::public.leave_status end,
      decided_by_ai = true,
      decided_at    = now(),
      decision_note = why,
      ai_status     = case when final = 'approve' then 'approved' else 'rejected' end,
      ai_reason     = why,
      ai_model      = model,
      ai_facts      = f,
      ai_decided_at = now()
  where id = request;
  return case when final = 'approve' then 'approved' else 'rejected' end;
end;
$$;

revoke execute on function public.ai_leave_facts(uuid)                  from public, anon, authenticated;
revoke execute on function public.apply_ai_decision(uuid, text, text, text) from public, anon, authenticated;
grant  execute on function public.ai_leave_facts(uuid)                  to service_role;
grant  execute on function public.apply_ai_decision(uuid, text, text, text) to service_role;
grant  execute on function public.leave_balance_for(uuid, int)          to service_role;

-- ---------- 5. A person reverses an AI decision -----------------------------
-- Owner/HR, or the person's manager, within 14 days of the AI's decision.
create or replace function public.override_ai_decision(request uuid, approve boolean, reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r  public.leave_requests;
  me uuid := private.my_employee_id();
  lt public.leave_types;
  left_days int;
begin
  select * into r from public.leave_requests where id = request for update;
  if r.id is null or not private.can_see_employee(r.employee_id) then
    raise exception 'Request not found' using errcode = 'P0002';
  end if;
  if r.employee_id = me then
    raise exception 'You can''t decide your own request' using errcode = '42501';
  end if;
  if private.my_role() not in ('owner', 'hr', 'manager') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not r.decided_by_ai or r.ai_decided_at < now() - interval '14 days' then
    raise exception 'Only AI decisions from the last 14 days can be changed here' using errcode = 'P0001';
  end if;
  if (approve and r.status = 'approved') or (not approve and r.status = 'rejected') then
    raise exception 'It is already %', r.status using errcode = 'P0001';
  end if;

  if approve then
    -- turning a rejection into an approval: the days must still be free and available
    if exists (select 1 from public.leave_requests o
               where o.employee_id = r.employee_id and o.id <> r.id and o.status in ('pending', 'approved')
                 and o.start_date <= r.end_date and o.end_date >= r.start_date) then
      raise exception 'They already have other time off on these days' using errcode = 'P0001';
    end if;
    select * into lt from public.leave_types where id = r.leave_type_id;
    if lt.uses_balance then
      select b.remaining into left_days from public.leave_balance_for(r.employee_id, extract(year from r.start_date)::int) b;
      if r.days > left_days then
        raise exception 'Not enough holiday days left (% needed, % left)', r.days, left_days using errcode = 'P0001';
      end if;
    end if;
  end if;

  update public.leave_requests
  set status = case when approve then 'approved'::public.leave_status else 'rejected'::public.leave_status end,
      decided_by = me,
      decided_by_ai = false,
      decided_at = now(),
      decision_note = coalesce(nullif(trim(reason), ''), case when approve then 'Approved by a manager.' else 'Rejected by a manager.' end)
  where id = r.id;
end;
$$;

revoke execute on function public.override_ai_decision(uuid, boolean, text) from public, anon;
grant  execute on function public.override_ai_decision(uuid, boolean, text) to authenticated;

alter table public.leave_requests
  add column review_requested_at timestamptz,
  add column review_comment      text check (char_length(review_comment) <= 500);

grant select (review_requested_at, review_comment) on public.leave_requests to authenticated;

create or replace function public.request_human_review(request uuid, comment text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r  public.leave_requests;
  lt public.leave_types;
  left_days int;
begin
  select * into r from public.leave_requests
  where id = request and employee_id = private.my_employee_id()
  for update;
  if r.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if not r.decided_by_ai or r.ai_decided_at < now() - interval '14 days' then
    raise exception 'You can ask for a review of AI decisions from the last 14 days' using errcode = 'P0001';
  end if;
  if r.status <> 'rejected' then
    raise exception 'Only rejected requests can be reviewed' using errcode = 'P0001';
  end if;

  -- going back to "waiting" uses the days again, so they must still be free and available
  if exists (select 1 from public.leave_requests o
             where o.employee_id = r.employee_id and o.id <> r.id and o.status in ('pending', 'approved')
               and o.start_date <= r.end_date and o.end_date >= r.start_date) then
    raise exception 'You already have other time off on these days' using errcode = 'P0001';
  end if;
  select * into lt from public.leave_types where id = r.leave_type_id;
  if lt.uses_balance then
    select b.remaining into left_days from public.leave_balance_for(r.employee_id, extract(year from r.start_date)::int) b;
    if r.days > left_days then
      raise exception 'Not enough holiday days left for a review (% needed, % left)', r.days, left_days using errcode = 'P0001';
    end if;
  end if;

  update public.leave_requests
  set status = 'pending',
      decided_by_ai = false,
      decided_at = null,
      decision_note = null,
      review_requested_at = now(),
      review_comment = nullif(trim(comment), '')
  where id = r.id;
end;
$$;

revoke execute on function public.request_human_review(uuid, text) from public, anon;
grant  execute on function public.request_human_review(uuid, text) to authenticated;

-- ---------- 6. The employee asks a person to review an AI decision -----------
-- People have the right to have a person look at an automated decision about them.
-- The request goes back to "waiting", and a manager decides (the AI won't decide it again).
alter table public.leave_requests
  add column review_requested_at timestamptz,
  add column review_comment      text check (char_length(review_comment) <= 500);

grant select (review_requested_at, review_comment) on public.leave_requests to authenticated;

create or replace function public.request_human_review(request uuid, comment text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  r  public.leave_requests;
  lt public.leave_types;
  left_days int;
begin
  select * into r from public.leave_requests
  where id = request and employee_id = private.my_employee_id()
  for update;
  if r.id is null then raise exception 'Request not found' using errcode = 'P0002'; end if;
  if not r.decided_by_ai or r.ai_decided_at < now() - interval '14 days' then
    raise exception 'You can ask for a review of AI decisions from the last 14 days' using errcode = 'P0001';
  end if;
  if r.status <> 'rejected' then
    raise exception 'Only rejected requests can be reviewed' using errcode = 'P0001';
  end if;

  -- going back to "waiting" uses the days again, so they must still be free and available
  if exists (select 1 from public.leave_requests o
             where o.employee_id = r.employee_id and o.id <> r.id and o.status in ('pending', 'approved')
               and o.start_date <= r.end_date and o.end_date >= r.start_date) then
    raise exception 'You already have other time off on these days' using errcode = 'P0001';
  end if;
  select * into lt from public.leave_types where id = r.leave_type_id;
  if lt.uses_balance then
    select b.remaining into left_days from public.leave_balance_for(r.employee_id, extract(year from r.start_date)::int) b;
    if r.days > left_days then
      raise exception 'Not enough holiday days left for a review (% needed, % left)', r.days, left_days using errcode = 'P0001';
    end if;
  end if;

  update public.leave_requests
  set status = 'pending',
      decided_by_ai = false,
      decided_at = null,
      decision_note = null,
      review_requested_at = now(),
      review_comment = nullif(trim(comment), '')
  where id = r.id;
end;
$$;

revoke execute on function public.request_human_review(uuid, text) from public, anon;
grant  execute on function public.request_human_review(uuid, text) to authenticated;