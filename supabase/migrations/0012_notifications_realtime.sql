-- =====================================================================
-- ShiftPilot · Step 14b · Notifications in real time
-- =====================================================================
-- Supabase Realtime sends each new notification to the open app right away
-- (no waiting for the next check). Realtime applies the "Own notifications" RLS policy
-- to every listener, so each person only ever receives their own.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;