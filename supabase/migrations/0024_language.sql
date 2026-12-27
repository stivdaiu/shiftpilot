-- =====================================================================
-- ShiftPilot · Step 23a · Each person's language (Shqip, English, Italiano)
-- =====================================================================
-- Saved per person, so it follows them on every device. Before login (landing, login,
-- sign-up) the app uses a cookie / the browser's language instead.
-- Emails and notifications (step 23b) and the assistant (23c) also use this.

alter table public.employees
  add column if not exists language text not null default 'en' check (language in ('sq', 'en', 'it'));

-- Change my own language (nobody else's).
create or replace function public.set_my_language(lang text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  me public.employees := private.me();
begin
  if me.id is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if lang not in ('sq', 'en', 'it') then
    raise exception 'Choose Shqip, English or Italiano.' using errcode = 'P0001';
  end if;
  update public.employees set language = lang where id = me.id;
end;
$$;

revoke execute on function public.set_my_language(text) from public, anon;
grant  execute on function public.set_my_language(text) to authenticated;