-- =====================================================================
-- ShiftPilot · Step 22a · Calendar feed (Google / Apple / Outlook)
-- =====================================================================
-- Each person can make a private calendar link: /api/calendar/<token>.ics
-- Calendar apps read it without logging in, so the token is the key:
--   * 64 random characters, one link per person
--   * only that person can see their link (to add it on another device)
--   * "Make a new link" replaces it, and the old one stops working at once
--   * the feed is read-only and shows only what the person may see in the app
--   * nobody active (left the company, or inactive) -> the link stops working
-- The feed function is only for the server (service role), never for the browser.

create table public.calendar_feeds (
  employee_id  uuid primary key,
  company_id   uuid not null references public.companies (id) on delete cascade,
  token        text not null unique check (token ~ '^[0-9a-f]{64}$'),
  include_team boolean not null default false,   -- managers, HR, owner: also their team's shifts
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade
);

alter table public.calendar_feeds enable row level security;
revoke all on public.calendar_feeds from public, anon, authenticated;
grant select on public.calendar_feeds to authenticated;

create policy "See my own calendar link" on public.calendar_feeds for select to authenticated
  using (employee_id = (select private.my_employee_id()));

-- 64 random hex characters (two random UUIDs, without the dashes).
create or replace function private.new_feed_token()
returns text language sql volatile set search_path = ''
as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;

-- ---------- 1. Make / remake / remove my link --------------------------------------
-- Returns the token. Calling it again makes a NEW link (the old one stops working).
create or replace function public.make_calendar_feed(with_team boolean default false)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  me  public.employees := private.me();
  tok text := private.new_feed_token();
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  insert into public.calendar_feeds (employee_id, company_id, token, include_team)
  values (me.id, me.company_id, tok, with_team and me.role <> 'employee')
  on conflict (employee_id)
  do update set token = excluded.token, include_team = excluded.include_team,
                created_at = now(), last_used_at = null;
  return tok;
end;
$$;

-- Change "include my team" without changing the link.
create or replace function public.set_calendar_feed_team(with_team boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.employees := private.me();
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.calendar_feeds set include_team = with_team and me.role <> 'employee'
  where employee_id = me.id;
  if not found then
    raise exception 'Make your calendar link first.' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.remove_calendar_feed()
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.calendar_feeds where employee_id = private.my_employee_id();
end;
$$;

-- ---------- 2. The feed itself (server only) ----------------------------------------
-- Events from 30 days ago to 120 days ahead, with start/end as real moments (timestamptz,
-- using the company's time zone), so the .ics can be written in UTC.
--   kind: 'shift' | 'time_off' | 'holiday'
--   all_day: time off and holidays (use `day`)
-- Returns no rows for an unknown token or a person who is no longer active.
create or replace function public.calendar_feed_events(feed_token text)
returns table (
  uid text, kind text, day date, starts_at timestamptz, ends_at timestamptz, all_day boolean,
  title text, details text, company_name text, person_name text
)
language plpgsql security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  f    public.calendar_feeds;
  me   public.employees;
  c    public.companies;
  from_day date;
  to_day   date;
begin
  if feed_token is null or feed_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select * into f from public.calendar_feeds x where x.token = feed_token;
  if f.employee_id is null then
    return;
  end if;
  select * into me from public.employees e where e.id = f.employee_id and e.status = 'active';
  if me.id is null then
    return;
  end if;
  select * into c from public.companies x where x.id = me.company_id;

  update public.calendar_feeds set last_used_at = now() where employee_id = f.employee_id;

  from_day := (now() at time zone c.timezone)::date - 30;
  to_day   := (now() at time zone c.timezone)::date + 120;

  return query
  with mine as (
    -- whose shifts: me, plus (if asked) my team, or every team for owner/HR
    select e.id, e.full_name, t.name as team_name
    from public.employees e
    left join public.teams t on t.id = e.team_id
    where e.company_id = me.company_id and e.status = 'active'
      and (
        e.id = me.id
        or (f.include_team and me.role in ('owner', 'hr'))
        or (f.include_team and me.role = 'manager' and me.team_id is not null and e.team_id = me.team_id)
      )
  ),
  x as (
    select s.*, m.full_name, m.team_name, (s.employee_id = me.id) as is_me
    from private.effective_shifts(me.company_id, from_day, to_day) s
    join mine m on m.id = s.employee_id
    where s.source in ('regular', 'changed', 'time_off')
  )
  -- shifts
  select 'shift-' || x.employee_id || '-' || x.day || '-' || to_char(x.start_time, 'HH24MI') || '@shiftpilot',
         'shift', x.day,
         (x.day + x.start_time) at time zone c.timezone,
         (x.day + x.start_time + make_interval(secs => private.shift_hours(x.start_time, x.end_time) * 3600)) at time zone c.timezone,
         false,
         case when x.is_me then coalesce(st.name, 'Shift') || ' ' || private.hhmm(x.start_time) || '–' || private.hhmm(x.end_time)
              else x.full_name || ': ' || coalesce(st.name, 'Shift') || ' ' || private.hhmm(x.start_time) || '–' || private.hhmm(x.end_time) end,
         concat_ws(' · ', c.name, x.team_name, case when x.source = 'changed' then 'changed for this day' end, x.note),
         c.name, me.full_name
  from x
  left join public.shift_templates st on st.id = x.template_id
  where x.start_time is not null
  union all
  -- time off (all day)
  select 'off-' || x.employee_id || '-' || x.day || '@shiftpilot', 'time_off', x.day, null, null, true,
         case when x.is_me then x.note else x.full_name || ': ' || x.note end,
         c.name, c.name, me.full_name
  from x
  where x.source = 'time_off'
  union all
  -- public holidays (once, all day)
  select 'holiday-' || h.day || '-' || me.company_id || '@shiftpilot', 'holiday', h.day, null, null, true,
         h.name || ' (public holiday)', c.name, c.name, me.full_name
  from public.company_holidays h
  where h.company_id = me.company_id and h.day between from_day and to_day
  order by 3, 4 nulls first;
end;
$$;

revoke execute on function private.new_feed_token()               from public, anon, authenticated;
revoke execute on function public.make_calendar_feed(boolean)      from public, anon;
revoke execute on function public.set_calendar_feed_team(boolean)  from public, anon;
revoke execute on function public.remove_calendar_feed()           from public, anon;
grant  execute on function public.make_calendar_feed(boolean)      to authenticated;
grant  execute on function public.set_calendar_feed_team(boolean)  to authenticated;
grant  execute on function public.remove_calendar_feed()           to authenticated;
-- the feed: only the server (service_role), never a browser
revoke execute on function public.calendar_feed_events(text)       from public, anon, authenticated;
grant  execute on function public.calendar_feed_events(text)       to service_role;