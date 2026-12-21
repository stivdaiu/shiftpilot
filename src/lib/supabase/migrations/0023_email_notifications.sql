-- =====================================================================
-- ShiftPilot · Step 22b · Email notifications
-- =====================================================================
-- Every notification (the bell) can also go out as an email:
--   1. A trigger on notifications puts an email in public.email_outbox, if the person wants
--      that kind of email (email_prefs; no row = everything on).
--   2. The server picks up waiting emails (claim_emails), sends them with Resend and marks
--      each one sent or failed (finish_email). Up to 3 tries.
-- Only the server (service role) reads the outbox. People only see and change their own settings.
-- Every email has an unsubscribe link with the person's own token.
--
-- Kinds of email (each can be turned off):
--   time_off   your time off was approved / not approved / changed / cancelled
--   approvals  a request is waiting for your decision (managers, HR, owner)
--   swaps      shift swaps: asked, accepted, declined, approved, not approved, cancelled
--   schedule   your shifts changed

-- ---------- 1. Settings -------------------------------------------------------------
create table public.email_prefs (
  employee_id       uuid primary key,
  company_id        uuid not null references public.companies (id) on delete cascade,
  enabled           boolean not null default true,
  time_off          boolean not null default true,
  approvals         boolean not null default true,
  swaps             boolean not null default true,
  schedule          boolean not null default true,
  unsubscribe_token text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  updated_at        timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade
);

alter table public.email_prefs enable row level security;
revoke all on public.email_prefs from public, anon, authenticated;
grant select (employee_id, enabled, time_off, approvals, swaps, schedule, updated_at) on public.email_prefs to authenticated;
create policy "See my email settings" on public.email_prefs for select to authenticated
  using (employee_id = (select private.my_employee_id()));

-- Which setting a notification kind belongs to.
create or replace function private.email_category(kind text)
returns text language sql immutable set search_path = ''
as $$
  select case
    when kind in ('request_approved', 'request_rejected', 'decision_changed', 'request_cancelled') then 'time_off'
    when kind in ('needs_decision', 'review_requested') then 'approvals'
    when kind like 'swap\_%' then 'swaps'
    when kind in ('schedule_changed', 'schedule_published') then 'schedule'
  end
$$;

-- My settings (defaults when I never changed them).
create or replace function public.my_email_prefs()
returns table (enabled boolean, time_off boolean, approvals boolean, swaps boolean, schedule boolean)
language sql stable security definer set search_path = ''
as $$
  select coalesce(p.enabled, true), coalesce(p.time_off, true), coalesce(p.approvals, true),
         coalesce(p.swaps, true), coalesce(p.schedule, true)
  from (select 1) one
  left join public.email_prefs p on p.employee_id = private.my_employee_id()
$$;

create or replace function public.set_email_prefs(
  all_on boolean, want_time_off boolean, want_approvals boolean, want_swaps boolean, want_schedule boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.employees := private.me();
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.email_prefs (employee_id, company_id, enabled, time_off, approvals, swaps, schedule, updated_at)
  values (me.id, me.company_id, coalesce(all_on, true), coalesce(want_time_off, true), coalesce(want_approvals, true),
          coalesce(want_swaps, true), coalesce(want_schedule, true), now())
  on conflict (employee_id) do update
  set enabled = excluded.enabled, time_off = excluded.time_off, approvals = excluded.approvals,
      swaps = excluded.swaps, schedule = excluded.schedule, updated_at = now();
end;
$$;

-- ---------- 2. Outbox ----------------------------------------------------------------
create table public.email_outbox (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid not null references public.companies (id) on delete cascade,
  employee_id     uuid not null,
  notification_id uuid unique references public.notifications (id) on delete set null,
  to_email        text not null,
  to_name         text not null,
  company_name    text not null,
  category        text not null,
  subject         text not null,
  body            text,
  link            text not null,
  status          text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed')),
  attempts        int  not null default 0,
  last_error      text,
  created_at      timestamptz not null default now(),
  next_try_at     timestamptz not null default now(),
  sent_at         timestamptz,
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade
);
create index email_outbox_waiting_idx on public.email_outbox (next_try_at) where status in ('pending', 'sending');

alter table public.email_outbox enable row level security;
revoke all on public.email_outbox from public, anon, authenticated;   -- server only

-- New notification -> an email, if they want it.
create or replace function private.queue_email()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  e   public.employees;
  c   public.companies;
  p   public.email_prefs;
  cat text := private.email_category(new.kind);
begin
  if cat is null then
    return null;
  end if;
  select * into e from public.employees where id = new.employee_id;
  if e.id is null or e.status <> 'active' or e.email is null then
    return null;   -- invited people get the invite email instead
  end if;
  select * into p from public.email_prefs where employee_id = e.id;
  if p.employee_id is not null and (
       not p.enabled
       or (cat = 'time_off'  and not p.time_off)
       or (cat = 'approvals' and not p.approvals)
       or (cat = 'swaps'     and not p.swaps)
       or (cat = 'schedule'  and not p.schedule)) then
    return null;
  end if;
  select * into c from public.companies where id = new.company_id;

  insert into public.email_outbox
    (company_id, employee_id, notification_id, to_email, to_name, company_name, category, subject, body, link)
  values
    (new.company_id, e.id, new.id, e.email, e.full_name, c.name, cat, new.title, new.body, coalesce(new.link, '/'))
  on conflict (notification_id) do nothing;
  return null;
end;
$$;

create trigger notifications_queue_email
  after insert on public.notifications
  for each row execute function private.queue_email();

-- ---------- 3. For the server: pick up and finish emails -------------------------------
-- Takes up to `how_many` waiting emails and marks them "sending" (two servers never take the
-- same one). An email stuck in "sending" for 10 minutes is picked up again.
-- Each email also gets the person's unsubscribe token (created when missing).
create or replace function public.claim_emails(how_many int default 20)
returns table (
  id uuid, to_email text, to_name text, company_name text, category text,
  subject text, body text, link text, unsubscribe_token text
)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  -- make sure everyone in the batch has a settings row (for the unsubscribe token)
  insert into public.email_prefs (employee_id, company_id)
  select distinct o.employee_id, o.company_id from public.email_outbox o
  where o.status in ('pending', 'sending') and o.next_try_at <= now()
  on conflict (employee_id) do nothing;

  return query
  with picked as (
    select o.id from public.email_outbox o
    where (o.status = 'pending' and o.next_try_at <= now())
       or (o.status = 'sending' and o.next_try_at <= now() - interval '10 minutes')
    order by o.created_at
    limit greatest(1, least(how_many, 100))
    for update skip locked
  ),
  marked as (
    update public.email_outbox o
    set status = 'sending', attempts = o.attempts + 1, next_try_at = now()
    from picked where o.id = picked.id
    returning o.*
  )
  select m.id, m.to_email, m.to_name, m.company_name, m.category, m.subject, m.body, m.link, p.unsubscribe_token
  from marked m
  join public.email_prefs p on p.employee_id = m.employee_id;
end;
$$;

-- After sending: ok -> sent; error -> try again later (1, 5, then give up after 3 tries).
create or replace function public.finish_email(email uuid, ok boolean, error_text text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.email_outbox o
  set status      = case when ok then 'sent' when o.attempts >= 3 then 'failed' else 'pending' end,
      sent_at     = case when ok then now() end,
      last_error  = case when ok then null else left(error_text, 500) end,
      next_try_at = case when ok then o.next_try_at
                         else now() + case o.attempts when 1 then interval '1 minute' else interval '5 minutes' end end
  where o.id = email;
end;
$$;

-- One-click unsubscribe from the link in an email (no login). Returns false for an unknown token.
create or replace function public.unsubscribe_email(token text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if token is null or token !~ '^[0-9a-f]{64}$' then
    return false;
  end if;
  update public.email_prefs set enabled = false, updated_at = now() where unsubscribe_token = token;
  return found;
end;
$$;

-- ---------- 4. Grants ---------------------------------------------------------------
revoke execute on function private.email_category(text)                    from public, anon;
revoke execute on function private.queue_email()                           from public, anon, authenticated;
revoke execute on function public.my_email_prefs()                         from public, anon;
revoke execute on function public.set_email_prefs(boolean, boolean, boolean, boolean, boolean) from public, anon;
grant  execute on function public.my_email_prefs()                         to authenticated;
grant  execute on function public.set_email_prefs(boolean, boolean, boolean, boolean, boolean) to authenticated;
-- server only
revoke execute on function public.claim_emails(int)                        from public, anon, authenticated;
revoke execute on function public.finish_email(uuid, boolean, text)        from public, anon, authenticated;
revoke execute on function public.unsubscribe_email(text)                  from public, anon, authenticated;
grant  execute on function public.claim_emails(int)                        to service_role;
grant  execute on function public.finish_email(uuid, boolean, text)        to service_role;
grant  execute on function public.unsubscribe_email(text)                  to service_role;