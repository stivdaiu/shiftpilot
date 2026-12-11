-- =====================================================================
-- ShiftPilot · Step 14 · Notifications (the bell)
-- =====================================================================
-- The database writes notifications itself, with a trigger on leave_requests,
-- so they're created no matter who changed the request: a person, ShiftPilot AI, or a form.
--
--   employee  <- "Approved: 21–25 Dec" / "Not approved…" / "Your decision was changed"
--   approvers <- "Needs your decision" (new request, or ShiftPilot AI passed it to a person)
--                "Asked for a person to review" / "Cancelled approved time off"
--   approvers = owner and HR, plus the manager of the employee's team (never the employee).
--
-- With ShiftPilot AI on, approvers are NOT told about every new request: most are decided
-- in seconds. They're told only when the AI passes one to a person.

-- ---------- 1. Table ---------------------------------------------------------
create table public.notifications (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null,
  employee_id      uuid not null,                      -- who gets it
  kind             text not null check (kind in (
                     'request_approved', 'request_rejected', 'decision_changed',
                     'needs_decision', 'review_requested', 'request_cancelled')),
  title            text not null check (char_length(title) between 1 and 200),
  body             text check (char_length(body) <= 600),
  link             text check (link ~ '^/[a-z0-9/_-]*$'),  -- only links inside the app
  leave_request_id uuid references public.leave_requests (id) on delete cascade,
  read_at          timestamptz,
  created_at       timestamptz not null default now(),
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade
);

create index notifications_recent_idx on public.notifications (employee_id, created_at desc);
create index notifications_unread_idx on public.notifications (employee_id) where read_at is null;

alter table public.notifications enable row level security;

-- Everyone sees only their own notifications, and can only mark them as read.
create policy "Own notifications" on public.notifications for select to authenticated
  using (employee_id = (select private.my_employee_id()));
create policy "Mark own notifications read" on public.notifications for update to authenticated
  using (employee_id = (select private.my_employee_id()))
  with check (employee_id = (select private.my_employee_id()));

revoke insert, update, delete on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;  -- the only column people can change
revoke all on public.notifications from anon;

-- ---------- 2. Helpers -------------------------------------------------------
-- "21–25 Dec", "9 Dec", "28 Dec – 2 Jan"
create or replace function private.short_range(from_day date, to_day date)
returns text language sql immutable set search_path = ''
as $$
  select case
    when from_day = to_day then to_char(from_day, 'FMDD Mon')
    when date_trunc('month', from_day) = date_trunc('month', to_day)
      then to_char(from_day, 'FMDD') || '–' || to_char(to_day, 'FMDD Mon')
    else to_char(from_day, 'FMDD Mon') || ' – ' || to_char(to_day, 'FMDD Mon')
  end;
$$;

create or replace function private.notify(
  company uuid, recipient uuid, what text, head text, detail text, target text, request uuid
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notifications (company_id, employee_id, kind, title, body, link, leave_request_id)
  values (company, recipient, what, left(head, 200), left(detail, 600), target, request);
  -- keep the list short: notifications older than 90 days are removed
  delete from public.notifications where employee_id = recipient and created_at < now() - interval '90 days';
end;
$$;

-- Everyone who can decide on this employee's requests (not the employee themself).
create or replace function private.notify_approvers(r public.leave_requests, what text, head text, detail text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  team uuid;
  approver uuid;
begin
  select team_id into team from public.employees where id = r.employee_id;
  for approver in
    select e.id from public.employees e
    where e.company_id = r.company_id
      and e.status = 'active'
      and e.id <> r.employee_id
      and (e.role in ('owner', 'hr') or (e.role = 'manager' and team is not null and e.team_id = team))
  loop
    perform private.notify(r.company_id, approver, what, head, detail, '/time-off/approvals', r.id);
  end loop;
end;
$$;

-- ---------- 3. The trigger -------------------------------------------------
create or replace function private.notify_leave_change()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  who       text;
  type_name text;
  dates     text;
  by_name   text;
  ai_on     boolean;
begin
  select full_name into who from public.employees where id = new.employee_id;
  select t.name, (t.ai_decides and c.ai_approvals) into type_name, ai_on
  from public.leave_types t join public.companies c on c.id = t.company_id
  where t.id = new.leave_type_id;
  dates := private.short_range(new.start_date, new.end_date);

  if tg_op = 'INSERT' then
    -- ShiftPilot AI decides first when it's on; approvers hear about it only if it passes it on.
    if new.status = 'pending' and not coalesce(ai_on, false) then
      perform private.notify_approvers(new, 'needs_decision',
        who || ' asked for ' || dates,
        type_name || ', ' || new.days || case when new.days = 1 then ' day' else ' days' end
          || coalesce('. Note: ' || new.note, ''));
    end if;
    return new;
  end if;

  -- ShiftPilot AI passed it to a person
  if new.status = 'pending' and new.ai_status = 'escalated' and old.ai_status is distinct from 'escalated' then
    perform private.notify_approvers(new, 'needs_decision',
      who || ' asked for ' || dates || ': needs your decision',
      'ShiftPilot AI: ' || coalesce(new.ai_reason, 'a person should decide this one.'));
  end if;

  -- The employee asked a person to review an AI rejection
  if new.review_requested_at is not null and old.review_requested_at is distinct from new.review_requested_at then
    perform private.notify_approvers(new, 'review_requested',
      who || ' asked a person to review ' || dates,
      coalesce('“' || new.review_comment || '”', 'ShiftPilot AI said no. Please take a look.'));
  end if;

  -- Decided (pending -> approved/rejected), or a decision was changed (approved <-> rejected)
  if new.status in ('approved', 'rejected') and old.status is distinct from new.status then
    by_name := case when new.decided_by_ai then 'ShiftPilot AI'
                    else coalesce((select full_name from public.employees where id = new.decided_by), 'your manager') end;
    perform private.notify(new.company_id, new.employee_id,
      case when old.status = 'pending' then
             case when new.status = 'approved' then 'request_approved' else 'request_rejected' end
           else 'decision_changed' end,
      case when new.status = 'approved' then 'Approved: ' else 'Not approved: ' end || type_name || ', ' || dates,
      case when old.status <> 'pending' then 'Decision changed by ' else 'By ' end || by_name
        || coalesce('. ' || new.decision_note, '')
        || case when new.status = 'rejected' and new.decided_by_ai
                then '. You can ask a person to review it.' else '' end,
      '/time-off', new.id);
  end if;

  -- An approved request was cancelled: the team calendar changes
  if new.status = 'cancelled' and old.status = 'approved' then
    perform private.notify_approvers(new, 'request_cancelled',
      who || ' cancelled ' || dates, type_name || ' that was approved is cancelled.');
  end if;

  return new;
end;
$$;

create trigger leave_requests_notify
  after insert or update on public.leave_requests
  for each row execute function private.notify_leave_change();

revoke execute on function private.notify(uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;
revoke execute on function private.notify_approvers(public.leave_requests, text, text, text) from public, anon, authenticated;