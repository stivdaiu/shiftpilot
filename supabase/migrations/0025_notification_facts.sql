-- =====================================================================
-- ShiftPilot · Step 23b · Notifications and emails in each person's language
-- =====================================================================
-- Before: the database wrote every notification as an English sentence (title + body).
-- Now:    it ALSO saves the facts in notifications.params (jsonb), e.g.
--           {"event":"day_changed","day":"2026-12-25","times":"16:00–24:00"}
--         and the app writes the sentence in the reader's language (Shqip / English /
--         Italiano). The English title and body stay as a fallback.
--   * time off: the facts are filled in automatically from the request (a trigger)
--   * schedule and swaps: their functions now pass the facts (same logic as before)
--   * emails: the outbox keeps the kind, the facts and the person's language, so the
--     email is written in their language too

-- ---------- 1. Facts on notifications ------------------------------------------------
alter table public.notifications add column if not exists params jsonb not null default '{}'::jsonb;

-- private.notify gets an optional 8th argument: the facts. Calls with 7 arguments still work.
drop function if exists private.notify(uuid, uuid, text, text, text, text, uuid);
create or replace function private.notify(
  company uuid, recipient uuid, what text, head text, detail text, target text, request uuid,
  facts jsonb default '{}'::jsonb
)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.notifications (company_id, employee_id, kind, title, body, link, leave_request_id, params)
  values (company, recipient, what, left(head, 200), left(detail, 600), target, request, coalesce(facts, '{}'::jsonb));
  -- keep the list short: notifications older than 90 days are removed
  delete from public.notifications where employee_id = recipient and created_at < now() - interval '90 days';
end;
$$;
revoke execute on function private.notify(uuid, uuid, text, text, text, text, uuid, jsonb) from public, anon, authenticated;

-- Time off: fill the facts from the request.
create or replace function private.leave_facts()
returns trigger language plpgsql security definer set search_path = ''
as $$
declare
  r public.leave_requests;
begin
  if new.leave_request_id is null or new.params <> '{}'::jsonb then
    return new;
  end if;
  select * into r from public.leave_requests where id = new.leave_request_id;
  if r.id is null then
    return new;
  end if;
  new.params := jsonb_strip_nulls(jsonb_build_object(
    'who',       (select full_name from public.employees where id = r.employee_id),
    'type',      (select name from public.leave_types where id = r.leave_type_id),
    'from',      r.start_date,
    'to',        r.end_date,
    'days',      r.days,
    'status',    r.status,
    'by_ai',     r.decided_by_ai,
    'by',        case when r.decided_by_ai then null
                      else (select full_name from public.employees where id = r.decided_by) end,
    'escalated', r.ai_status = 'escalated',
    'ai_reason', r.ai_reason,
    'decision_note', r.decision_note,
    'request_note',  r.note,
    'review_comment', r.review_comment
  ));
  return new;
end;
$$;
revoke execute on function private.leave_facts() from public, anon, authenticated;

drop trigger if exists notifications_leave_facts on public.notifications;
create trigger notifications_leave_facts
  before insert on public.notifications
  for each row execute function private.leave_facts();

-- Swaps: the facts of a swap, for its notifications.
create or replace function private.swap_facts(s public.shift_swaps)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'kind',       s.kind,
    'requester',  (select full_name from public.employees where id = s.requester_id),
    'taker',      (select full_name from public.employees where id = s.taker_id),
    'day',        s.day,
    'from',       private.hhmm(s.start_time),
    'to',         private.hhmm(s.end_time),
    'their_day',  s.their_day,
    'their_from', private.hhmm(s.their_start),
    'their_to',   private.hhmm(s.their_end),
    'note',       s.note
  ))
$$;
revoke execute on function private.swap_facts(public.shift_swaps) from public, anon, authenticated;

-- ---------- 2. Schedule and swap functions pass the facts ----------------------------
-- (Same as in 0018 and 0021; only the last argument of each private.notify call is new.)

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
      '/schedule?week=' || to_char(private.week_monday(from_day), 'YYYY-MM-DD'), null,
      jsonb_build_object('event', case when had then 'regular_changes' else 'regular_starts' end, 'from', from_day));
  end if;
end;
$$;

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
      '/schedule?week=' || to_char(private.week_monday(on_day), 'YYYY-MM-DD'), null,
      jsonb_build_object('event', case when times is null then 'day_off' else 'day_changed' end, 'day', on_day, 'times', times, 'note', nullif(btrim(day_note), '')));
  end if;
end;
$$;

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
      '/schedule?week=' || to_char(private.week_monday(on_day), 'YYYY-MM-DD'), null,
      jsonb_build_object('event', 'day_reset', 'day', on_day, 'times', times));
  end if;
end;
$$;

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
    perform private.notify(s.company_id, approver, 'swap_accepted', head, detail, '/schedule/swaps', null,
      private.swap_facts(s) || jsonb_build_object('for', 'approver'));
  end loop;
end;
$$;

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
      nullif(btrim(swap_note), ''), '/schedule/swaps', null,
      jsonb_build_object('kind', swap_kind, 'requester', me.full_name, 'by', me.full_name,
        'day', on_day, 'from', private.hhmm(mine.start_time), 'to', private.hhmm(mine.end_time),
        'their_day', t_day, 'their_from', private.hhmm(t_from), 'their_to', private.hhmm(t_to),
        'to_you', target.id is not null, 'note', nullif(btrim(swap_note), '')));
  end loop;

  return new_id;
end;
$$;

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
      null, '/schedule/swaps', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name));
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
    'Now it needs approval.', '/schedule/swaps', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name));
  perform private.notify_swap_approvers(s,
    case when s.kind = 'swap'
         then (select full_name from public.employees where id = s.requester_id) || ' and ' || me.full_name || ' want to swap shifts'
         else me.full_name || ' wants to take ' || (select full_name from public.employees where id = s.requester_id)
              || '''s shift' end,
    private.shift_label(s.day, s.start_time, s.end_time)
      || case when s.kind = 'swap' then ' ↔ ' || private.shift_label(s.their_day, s.their_start, s.their_end) else '' end);
end;
$$;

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
    perform private.notify(s.company_id, s.requester_id, 'swap_rejected', head, nullif(btrim(decide_reason), ''), '/schedule/swaps', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name, 'reason', nullif(btrim(decide_reason), '')));
    perform private.notify(s.company_id, s.taker_id,     'swap_rejected', head, nullif(btrim(decide_reason), ''), '/schedule/swaps', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name, 'reason', nullif(btrim(decide_reason), '')));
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
  perform private.notify(s.company_id, s.requester_id, 'swap_approved', head, 'Your schedule is updated.', '/schedule', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name));
  perform private.notify(s.company_id, s.taker_id,     'swap_approved', head, 'Your schedule is updated.', '/schedule', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name));
end;
$$;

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
      null, '/schedule/swaps', null,
      private.swap_facts(s) || jsonb_build_object('by', me.full_name));
  end if;
end;
$$;

-- ---------- 3. Emails in the person's language ---------------------------------------
alter table public.email_outbox
  add column if not exists kind     text,
  add column if not exists params   jsonb not null default '{}'::jsonb,
  add column if not exists language text not null default 'en';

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
    (company_id, employee_id, notification_id, to_email, to_name, company_name, category,
     subject, body, link, kind, params, language)
  values
    (new.company_id, e.id, new.id, e.email, e.full_name, c.name, cat,
     new.title, new.body, coalesce(new.link, '/'), new.kind, new.params, e.language)
  on conflict (notification_id) do nothing;
  return null;
end;
$$;

-- claim_emails now also returns kind, params and language (the app writes the email in that language;
-- subject/body are the English fallback).
drop function if exists public.claim_emails(int);
create function public.claim_emails(how_many int default 20)
returns table (
  id uuid, to_email text, to_name text, company_name text, category text,
  subject text, body text, link text, unsubscribe_token text,
  kind text, params jsonb, language text
)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
begin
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
  select m.id, m.to_email, m.to_name, m.company_name, m.category, m.subject, m.body, m.link,
         p.unsubscribe_token, m.kind, m.params, m.language
  from marked m
  join public.email_prefs p on p.employee_id = m.employee_id;
end;
$$;
revoke execute on function public.claim_emails(int) from public, anon, authenticated;
grant  execute on function public.claim_emails(int) to service_role;