-- =====================================================================
-- ShiftPilot · Step 21B · Shift swaps
-- =====================================================================
-- An employee (or manager) asks to:
--   give_away  someone else takes my shift (one colleague, or anyone in my team)
--   swap       a colleague takes my shift and I take one of theirs
-- Then:  open      -> a colleague accepts (accepted) or declines (declined)
--        accepted  -> an approver approves (approved: the schedule changes) or rejects (rejected)
--        open/accepted -> the requester can cancel (cancelled)
-- Approvers are the same as for time off: owner and HR, and the team's manager when the company
-- lets managers approve (companies.managers_can_approve). Nobody approves their own swap.
-- Approving re-checks everything, because the schedule may have changed since the request.

-- ---------- 1. Table --------------------------------------------------------------
create table public.shift_swaps (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete cascade,
  team_id       uuid not null,
  kind          text not null check (kind in ('give_away', 'swap')),
  requester_id  uuid not null,
  day           date not null,                 -- the requester's shift
  start_time    time not null,
  end_time      time not null,
  template_id   uuid,
  target_id     uuid,                          -- the colleague asked (null = anyone in the team)
  their_day     date,                          -- swap only: the colleague's shift
  their_start   time,
  their_end     time,
  their_template uuid,
  taker_id      uuid,                          -- who accepted
  status        text not null default 'open'
                check (status in ('open', 'accepted', 'declined', 'approved', 'rejected', 'cancelled')),
  note          text check (char_length(note) <= 300),
  reason        text check (char_length(reason) <= 300),   -- the approver's reason when rejecting
  decided_by    uuid references public.employees (id) on delete set null,
  decided_at    timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (kind = 'give_away' or (target_id is not null and their_day is not null and their_start is not null)),
  foreign key (requester_id, company_id) references public.employees (id, company_id) on delete cascade,
  foreign key (target_id, company_id)    references public.employees (id, company_id) on delete cascade,
  foreign key (taker_id, company_id)     references public.employees (id, company_id) on delete cascade,
  foreign key (team_id, company_id)      references public.teams (id, company_id) on delete cascade
);
create index shift_swaps_company_status_idx on public.shift_swaps (company_id, status);
create index shift_swaps_requester_idx      on public.shift_swaps (requester_id);
-- one active request per shift
create unique index shift_swaps_one_active
  on public.shift_swaps (requester_id, day, start_time) where status in ('open', 'accepted');

alter table public.shift_swaps enable row level security;
revoke all on public.shift_swaps from public, anon, authenticated;
grant select on public.shift_swaps to authenticated;

-- Who sees a swap: the people in it, their team (to take open ones), and the approvers.
create policy "View swaps" on public.shift_swaps for select to authenticated
  using (
    company_id = (select private.my_company_id())
    and (
      (select private.my_role()) in ('owner', 'hr')
      or requester_id = (select private.my_employee_id())
      or target_id    = (select private.my_employee_id())
      or taker_id     = (select private.my_employee_id())
      or team_id      = (select private.my_team_id())
    )
  );

-- ---------- 2. Notification kinds and link -------------------------------------------
alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'request_approved', 'request_rejected', 'decision_changed',
  'needs_decision', 'review_requested', 'request_cancelled',
  'schedule_published', 'schedule_changed',
  'swap_requested', 'swap_accepted', 'swap_declined', 'swap_approved', 'swap_rejected', 'swap_cancelled'));

-- ---------- 3. Helpers ------------------------------------------------------------
-- The logged-in, active person.
create or replace function private.me()
returns public.employees language sql stable security definer set search_path = ''
as $$
  select * from public.employees e where e.user_id = (select auth.uid()) and e.status = 'active'
$$;

-- A person's real shifts on a day, as a list for change_day: [{start_time, end_time, template_id}]
create or replace function private.day_shift_list(company uuid, emp uuid, on_day date)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'start_time', private.hhmm(x.start_time), 'end_time', private.hhmm(x.end_time),
           'template_id', x.template_id) order by x.start_time), '[]'::jsonb)
  from private.effective_shifts(company, on_day, on_day) x
  where x.employee_id = emp and x.start_time is not null
$$;

-- Does this person really work this shift on that day?
create or replace function private.has_shift(company uuid, emp uuid, on_day date, from_time time)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.effective_shifts(company, on_day, on_day) x
    where x.employee_id = emp and x.start_time = from_time
  )
$$;

-- Is this person free for a shift (not on time off, not already working then)?
-- `ignore_day`/`ignore_start` leaves out one of their own shifts (the one they give in a swap).
create or replace function private.free_for(company uuid, emp uuid, on_day date, from_time time, to_time time,
                                            ignore_day date default null, ignore_start time default null)
returns text   -- null = free; otherwise the reason
language plpgsql stable security definer set search_path = ''
as $$
declare
  want tsrange := private.shift_range(on_day, from_time, to_time);
  hit  record;
begin
  select x.* into hit from private.effective_shifts(company, on_day - 1, on_day + 1) x
  where x.employee_id = emp
    and (
      (x.source = 'time_off' and x.day = on_day)
      or (x.start_time is not null
          and not (x.day is not distinct from ignore_day and x.start_time is not distinct from ignore_start)
          and private.shift_range(x.day, x.start_time, x.end_time) && want)
    )
  limit 1;
  if not found then
    return null;
  end if;
  if hit.source = 'time_off' then
    return 'on time off that day';
  end if;
  return 'already working ' || private.hhmm(hit.start_time) || '–' || private.hhmm(hit.end_time)
         || case when hit.day <> on_day then ' on ' || private.short_day(hit.day) else '' end;
end;
$$;

-- "Fri 25 Dec, 08:00–16:00"
create or replace function private.shift_label(on_day date, from_time time, to_time time)
returns text language sql immutable set search_path = ''
as $$ select private.short_day(on_day) || ', ' || private.hhmm(from_time) || '–' || private.hhmm(to_time) $$;

-- Can the logged-in user approve swaps for this team?
create or replace function private.can_approve_swap(team uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce(
    private.my_role() in ('owner', 'hr')
    or (private.my_role() = 'manager' and team = private.my_team_id()
        and (select c.managers_can_approve from public.companies c where c.id = private.my_company_id())),
    false)
$$;

-- Tell the approvers of a team (not the people in the swap).
create or replace function private.notify_swap_approvers(s public.shift_swaps, head text, detail text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  approver uuid;
  managers boolean;
begin
  select c.managers_can_approve into managers from public.companies c where c.id = s.company_id;
  for approver in
    select e.id from public.employees e
    where e.company_id = s.company_id and e.status = 'active'
      and e.id not in (s.requester_id, coalesce(s.taker_id, s.requester_id))
      and (e.role in ('owner', 'hr') or (managers and e.role = 'manager' and e.team_id = s.team_id))
  loop
    perform private.notify(s.company_id, approver, 'swap_accepted', head, detail, '/schedule/swaps', null);
  end loop;
end;
$$;

-- ---------- 4. Ask ------------------------------------------------------------------
create or replace function public.request_swap(
  on_day date, shift_start time, swap_kind text default 'give_away',
  to_employee uuid default null, their_on_day date default null, their_shift_start time default null,
  swap_note text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me     public.employees := private.me();
  mine   record;
  theirs record;
  t_day  date;
  t_from time;
  t_to   time;
  t_tpl  uuid;
  target public.employees;
  why    text;
  new_id uuid;
  person uuid;
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if me.role in ('owner', 'hr') then
    raise exception 'Owner and HR aren''t scheduled.' using errcode = 'P0001';
  end if;
  if me.team_id is null then
    raise exception 'You need to be in a team to swap shifts.' using errcode = 'P0001';
  end if;
  if swap_kind not in ('give_away', 'swap') then
    raise exception 'Choose "give away" or "swap".' using errcode = 'P0001';
  end if;
  if on_day is null or on_day < current_date then
    raise exception 'You can only swap shifts from today on.' using errcode = 'P0001';
  end if;
  if char_length(swap_note) > 300 then
    raise exception 'Keep the note under 300 characters.' using errcode = 'P0001';
  end if;

  select x.* into mine from private.effective_shifts(me.company_id, on_day, on_day) x
  where x.employee_id = me.id and x.start_time = shift_start;
  if not found then
    raise exception 'You don''t have a shift starting at % on %.', private.hhmm(shift_start), private.short_day(on_day)
      using errcode = 'P0001';
  end if;

  if to_employee is not null then
    select * into target from public.employees e
    where e.id = to_employee and e.company_id = me.company_id;
    if target.id is null or target.id = me.id or target.status <> 'active' or target.role in ('owner', 'hr')
       or target.team_id is distinct from me.team_id then
      raise exception 'Choose an active colleague from your team.' using errcode = 'P0001';
    end if;
  end if;

  if swap_kind = 'swap' then
    if target.id is null then
      raise exception 'Choose the colleague you want to swap with.' using errcode = 'P0001';
    end if;
    if their_on_day is null or their_on_day < current_date then
      raise exception 'Choose one of their shifts from today on.' using errcode = 'P0001';
    end if;
    select x.* into theirs from private.effective_shifts(me.company_id, their_on_day, their_on_day) x
    where x.employee_id = target.id and x.start_time = their_shift_start;
    if not found then
      raise exception '% doesn''t have a shift starting at % on %.',
        target.full_name, private.hhmm(their_shift_start), private.short_day(their_on_day) using errcode = 'P0001';
    end if;
    t_day := theirs.day; t_from := theirs.start_time; t_to := theirs.end_time; t_tpl := theirs.template_id;
    why := private.free_for(me.company_id, me.id, their_on_day, t_from, t_to, on_day, shift_start);
    if why is not null then
      raise exception 'You can''t take their shift: you''re %.', why using errcode = 'P0001';
    end if;
  end if;

  if target.id is not null then
    why := private.free_for(me.company_id, target.id, on_day, mine.start_time, mine.end_time,
                            their_on_day, their_shift_start);
    if why is not null then
      raise exception '% can''t take it: %.', target.full_name, why using errcode = 'P0001';
    end if;
  end if;

  begin
    insert into public.shift_swaps
      (company_id, team_id, kind, requester_id, day, start_time, end_time, template_id,
       target_id, their_day, their_start, their_end, their_template, note)
    values
      (me.company_id, me.team_id, swap_kind, me.id, on_day, mine.start_time, mine.end_time, mine.template_id,
       target.id, t_day, t_from, t_to, t_tpl, nullif(btrim(swap_note), ''))
    returning id into new_id;
  exception when unique_violation then
    raise exception 'You already asked to swap this shift. Cancel that request first.' using errcode = 'P0001';
  end;

  -- tell the colleague, or everyone in the team who is free then
  for person in
    select e.id from public.employees e
    where e.company_id = me.company_id and e.status = 'active' and e.id <> me.id
      and e.role not in ('owner', 'hr')
      and (case when target.id is not null then e.id = target.id else e.team_id = me.team_id end)
      and private.free_for(me.company_id, e.id, on_day, mine.start_time, mine.end_time) is null
  loop
    perform private.notify(
      me.company_id, person, 'swap_requested',
      case when swap_kind = 'swap'
           then me.full_name || ' wants to swap: their ' || private.shift_label(on_day, mine.start_time, mine.end_time)
                || ' for your ' || private.shift_label(t_day, t_from, t_to)
           else me.full_name || ' asks ' || case when target.id is null then 'the team' else 'you' end
                || ' to take ' || private.shift_label(on_day, mine.start_time, mine.end_time) end,
      nullif(btrim(swap_note), ''), '/schedule/swaps', null);
  end loop;

  return new_id;
end;
$$;

-- ---------- 5. A colleague answers ----------------------------------------------------
create or replace function public.answer_swap(swap uuid, accept boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me  public.employees := private.me();
  s   public.shift_swaps;
  why text;
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into s from public.shift_swaps x where x.id = swap and x.company_id = me.company_id for update;
  if s.id is null then
    raise exception 'Swap not found.' using errcode = 'P0001';
  end if;
  if s.status <> 'open' then
    raise exception 'This swap was already answered.' using errcode = 'P0001';
  end if;
  if s.day < current_date then
    raise exception 'That shift is in the past.' using errcode = 'P0001';
  end if;
  if me.id = s.requester_id
     or (s.target_id is not null and me.id <> s.target_id)
     or (s.target_id is null and (me.team_id is distinct from s.team_id or me.role in ('owner', 'hr'))) then
    raise exception 'This request isn''t for you.' using errcode = 'P0001';
  end if;

  if not accept then
    if s.target_id is null then
      return;   -- an open request: saying no just means it stays open for the others
    end if;
    update public.shift_swaps set status = 'declined', taker_id = me.id, updated_at = now() where id = s.id;
    perform private.notify(s.company_id, s.requester_id, 'swap_declined',
      me.full_name || ' can''t take ' || private.shift_label(s.day, s.start_time, s.end_time),
      null, '/schedule/swaps', null);
    return;
  end if;

  why := private.free_for(s.company_id, me.id, s.day, s.start_time, s.end_time, s.their_day, s.their_start);
  if why is not null then
    raise exception 'You can''t take it: you''re %.', why using errcode = 'P0001';
  end if;

  update public.shift_swaps set status = 'accepted', taker_id = me.id, updated_at = now()
  where id = s.id returning * into s;

  perform private.notify(s.company_id, s.requester_id, 'swap_accepted',
    me.full_name || ' accepted your ' || case when s.kind = 'swap' then 'swap' else 'shift' end
      || ' (' || private.shift_label(s.day, s.start_time, s.end_time) || ')',
    'Now it needs approval.', '/schedule/swaps', null);
  perform private.notify_swap_approvers(s,
    case when s.kind = 'swap'
         then (select full_name from public.employees where id = s.requester_id) || ' and ' || me.full_name || ' want to swap shifts'
         else me.full_name || ' wants to take ' || (select full_name from public.employees where id = s.requester_id)
              || '''s shift' end,
    private.shift_label(s.day, s.start_time, s.end_time)
      || case when s.kind = 'swap' then ' ↔ ' || private.shift_label(s.their_day, s.their_start, s.their_end) else '' end);
end;
$$;

-- ---------- 6. The approver decides ---------------------------------------------------
create or replace function public.decide_swap(swap uuid, approve boolean, decide_reason text default null)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me   public.employees := private.me();
  s    public.shift_swaps;
  why  text;
  a    jsonb;
  b    jsonb;
  head text;
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into s from public.shift_swaps x where x.id = swap and x.company_id = me.company_id for update;
  if s.id is null then
    raise exception 'Swap not found.' using errcode = 'P0001';
  end if;
  if not private.can_approve_swap(s.team_id) then
    raise exception 'Only HR, the owner or the team''s manager can approve swaps.' using errcode = 'P0001';
  end if;
  if me.id in (s.requester_id, s.taker_id) then
    raise exception 'You can''t approve a swap you''re part of. Ask HR or the owner.' using errcode = 'P0001';
  end if;
  if s.status <> 'accepted' then
    raise exception 'Only accepted swaps can be decided.' using errcode = 'P0001';
  end if;
  if char_length(decide_reason) > 300 then
    raise exception 'Keep the reason under 300 characters.' using errcode = 'P0001';
  end if;

  if not approve then
    update public.shift_swaps
    set status = 'rejected', reason = nullif(btrim(decide_reason), ''), decided_by = me.id, decided_at = now(), updated_at = now()
    where id = s.id;
    head := 'Swap not approved: ' || private.shift_label(s.day, s.start_time, s.end_time);
    perform private.notify(s.company_id, s.requester_id, 'swap_rejected', head, nullif(btrim(decide_reason), ''), '/schedule/swaps', null);
    perform private.notify(s.company_id, s.taker_id,     'swap_rejected', head, nullif(btrim(decide_reason), ''), '/schedule/swaps', null);
    return;
  end if;

  -- re-check: the schedule may have changed since the request
  if s.day < current_date or (s.kind = 'swap' and s.their_day < current_date) then
    raise exception 'That shift is in the past. Reject the swap.' using errcode = 'P0001';
  end if;
  if not private.has_shift(s.company_id, s.requester_id, s.day, s.start_time) then
    raise exception 'The shift changed since the request (it''s no longer planned). Reject the swap.' using errcode = 'P0001';
  end if;
  if s.kind = 'swap' and not private.has_shift(s.company_id, s.taker_id, s.their_day, s.their_start) then
    raise exception 'The other shift changed since the request. Reject the swap.' using errcode = 'P0001';
  end if;
  why := private.free_for(s.company_id, s.taker_id, s.day, s.start_time, s.end_time, s.their_day, s.their_start);
  if why is not null then
    raise exception '% can''t take it any more: %.', (select full_name from public.employees where id = s.taker_id), why
      using errcode = 'P0001';
  end if;
  if s.kind = 'swap' then
    why := private.free_for(s.company_id, s.requester_id, s.their_day, s.their_start, s.their_end, s.day, s.start_time);
    if why is not null then
      raise exception '% can''t take the other shift any more: %.', (select full_name from public.employees where id = s.requester_id), why
        using errcode = 'P0001';
    end if;
  end if;

  -- 1. the requester gives their shift away
  select coalesce(jsonb_agg(x), '[]'::jsonb) into a
  from jsonb_array_elements(private.day_shift_list(s.company_id, s.requester_id, s.day)) x
  where (x ->> 'start_time')::time <> s.start_time;
  perform private.write_day(s.company_id, s.requester_id, s.day, a, 'Swap');

  -- 2. the taker gets it (and, in a swap, gives theirs)
  if s.kind = 'swap' and s.their_day = s.day then
    select coalesce(jsonb_agg(x), '[]'::jsonb) into b
    from jsonb_array_elements(private.day_shift_list(s.company_id, s.taker_id, s.day)) x
    where (x ->> 'start_time')::time <> s.their_start;
  else
    b := private.day_shift_list(s.company_id, s.taker_id, s.day);
  end if;
  b := b || jsonb_build_array(jsonb_build_object('start_time', private.hhmm(s.start_time), 'end_time', private.hhmm(s.end_time), 'template_id', s.template_id));
  perform private.write_day(s.company_id, s.taker_id, s.day, b, 'Swap');

  if s.kind = 'swap' then
    if s.their_day <> s.day then
      select coalesce(jsonb_agg(x), '[]'::jsonb) into b
      from jsonb_array_elements(private.day_shift_list(s.company_id, s.taker_id, s.their_day)) x
      where (x ->> 'start_time')::time <> s.their_start;
      perform private.write_day(s.company_id, s.taker_id, s.their_day, b, 'Swap');
    end if;
    a := private.day_shift_list(s.company_id, s.requester_id, s.their_day)
         || jsonb_build_array(jsonb_build_object('start_time', private.hhmm(s.their_start), 'end_time', private.hhmm(s.their_end), 'template_id', s.their_template));
    perform private.write_day(s.company_id, s.requester_id, s.their_day, a, 'Swap');
  end if;

  update public.shift_swaps
  set status = 'approved', decided_by = me.id, decided_at = now(), updated_at = now()
  where id = s.id;

  head := 'Swap approved: ' || private.shift_label(s.day, s.start_time, s.end_time)
          || case when s.kind = 'swap' then ' ↔ ' || private.shift_label(s.their_day, s.their_start, s.their_end) else '' end;
  perform private.notify(s.company_id, s.requester_id, 'swap_approved', head, 'Your schedule is updated.', '/schedule', null);
  perform private.notify(s.company_id, s.taker_id,     'swap_approved', head, 'Your schedule is updated.', '/schedule', null);
end;
$$;

-- Writes a person's day as a changed day (used by decide_swap). Same as change_day, without the
-- "who may plan" check (decide_swap already checked the approver) and without notifications.
create or replace function private.write_day(company uuid, emp uuid, on_day date, day_shifts jsonb, day_note text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform private.check_shift_list(company, day_shifts, private.short_day(on_day));
  insert into public.shift_day_changes (company_id, employee_id, day, note, changed_by, changed_at)
  values (company, emp, on_day, day_note, private.my_employee_id(), now())
  on conflict (employee_id, day)
  do update set note = excluded.note, changed_by = excluded.changed_by, changed_at = now();
  delete from public.shifts where employee_id = emp and day = on_day;
  insert into public.shifts (employee_id, day, start_time, end_time, template_id)
  select emp, on_day, (x ->> 'start_time')::time, (x ->> 'end_time')::time, nullif(x ->> 'template_id', '')::uuid
  from jsonb_array_elements(coalesce(day_shifts, '[]'::jsonb)) x
  order by (x ->> 'start_time')::time;
end;
$$;

-- ---------- 7. Cancel ---------------------------------------------------------------
create or replace function public.cancel_swap(swap uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me public.employees := private.me();
  s  public.shift_swaps;
begin
  select * into s from public.shift_swaps x where x.id = swap and x.requester_id = me.id for update;
  if s.id is null then
    raise exception 'Swap not found.' using errcode = 'P0001';
  end if;
  if s.status not in ('open', 'accepted') then
    raise exception 'This swap is already closed.' using errcode = 'P0001';
  end if;
  update public.shift_swaps set status = 'cancelled', updated_at = now() where id = s.id;
  if s.taker_id is not null then
    perform private.notify(s.company_id, s.taker_id, 'swap_cancelled',
      me.full_name || ' cancelled the swap (' || private.shift_label(s.day, s.start_time, s.end_time) || ')',
      null, '/schedule/swaps', null);
  end if;
end;
$$;

-- ---------- 8. List (with names), for the Swaps page and the assistant ----------------
-- what_i_can_do: 'answer' (open request I can accept), 'decide' (I approve it), 'cancel' (mine), null
create or replace function public.list_swaps(include_closed boolean default false)
returns table (
  id uuid, kind text, status text, day date, start_time time, end_time time,
  their_day date, their_start time, their_end time,
  requester_id uuid, requester_name text, target_id uuid, target_name text,
  taker_id uuid, taker_name text, team_name text, note text, reason text,
  created_at timestamptz, what_i_can_do text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  me public.employees := private.me();
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
  select s.id, s.kind, s.status, s.day, s.start_time, s.end_time,
         s.their_day, s.their_start, s.their_end,
         s.requester_id, r.full_name, s.target_id, tg.full_name, s.taker_id, tk.full_name, t.name,
         s.note, s.reason, s.created_at,
         case
           when s.status = 'open' and s.day >= current_date and s.requester_id <> me.id
                and (s.target_id = me.id or (s.target_id is null and me.team_id = s.team_id and me.role not in ('owner', 'hr')))
             then 'answer'
           when s.status = 'accepted' and private.can_approve_swap(s.team_id) and me.id not in (s.requester_id, s.taker_id)
             then 'decide'
           when s.status in ('open', 'accepted') and s.requester_id = me.id
             then 'cancel'
         end
  from public.shift_swaps s
  join public.employees r on r.id = s.requester_id
  left join public.employees tg on tg.id = s.target_id
  left join public.employees tk on tk.id = s.taker_id
  join public.teams t on t.id = s.team_id
  where s.company_id = me.company_id
    and (include_closed or (s.status in ('open', 'accepted') and s.day >= current_date))
    and (
      me.role in ('owner', 'hr')
      or me.id in (s.requester_id, s.target_id, s.taker_id)
      or s.team_id = me.team_id
    )
    -- an open request for one colleague is only for them (and the requester / approvers)
    and not (s.status = 'open' and s.target_id is not null and me.id not in (s.requester_id, s.target_id)
             and not private.can_approve_swap(s.team_id))
  order by s.day, s.start_time;
end;
$$;

-- ---------- 9. Grants -----------------------------------------------------------------
revoke execute on function private.me()                                              from public, anon;
grant  execute on function private.me()                                              to authenticated;
revoke execute on function private.day_shift_list(uuid, uuid, date)                  from public, anon, authenticated;
revoke execute on function private.has_shift(uuid, uuid, date, time)                 from public, anon, authenticated;
revoke execute on function private.free_for(uuid, uuid, date, time, time, date, time) from public, anon, authenticated;
revoke execute on function private.shift_label(date, time, time)                     from public, anon;
revoke execute on function private.can_approve_swap(uuid)                            from public, anon;
grant  execute on function private.can_approve_swap(uuid)                            to authenticated;
revoke execute on function private.notify_swap_approvers(public.shift_swaps, text, text) from public, anon, authenticated;
revoke execute on function private.write_day(uuid, uuid, date, jsonb, text)          from public, anon, authenticated;

revoke execute on function public.request_swap(date, time, text, uuid, date, time, text) from public, anon;
revoke execute on function public.answer_swap(uuid, boolean)                         from public, anon;
revoke execute on function public.decide_swap(uuid, boolean, text)                   from public, anon;
revoke execute on function public.cancel_swap(uuid)                                  from public, anon;
revoke execute on function public.list_swaps(boolean)                                from public, anon;
grant  execute on function public.request_swap(date, time, text, uuid, date, time, text) to authenticated;
grant  execute on function public.answer_swap(uuid, boolean)                         to authenticated;
grant  execute on function public.decide_swap(uuid, boolean, text)                   to authenticated;
grant  execute on function public.cancel_swap(uuid)                                  to authenticated;
grant  execute on function public.list_swaps(boolean)                                to authenticated;