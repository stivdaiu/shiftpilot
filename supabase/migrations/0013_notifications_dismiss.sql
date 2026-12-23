-- =====================================================================
-- ShiftPilot · Step 14c · Dismiss notifications
-- =====================================================================
-- People can hide a notification (the × button) or all read ones ("Clear all read").
-- It's hidden, not deleted, so "Undo" can bring it back. Hidden ones are removed with the
-- normal 90-day clean-up. The real history stays on the request itself.

alter table public.notifications add column dismissed_at timestamptz;

-- People may change only read_at and dismissed_at, and only on their own notifications
-- (the "Mark own notifications read" policy from 0011 already limits rows to their own).
grant update (dismissed_at) on public.notifications to authenticated;

-- The bell only shows notifications that aren't hidden.
drop index if exists public.notifications_recent_idx;
drop index if exists public.notifications_unread_idx;
create index notifications_recent_idx on public.notifications (employee_id, created_at desc) where dismissed_at is null;
create index notifications_unread_idx on public.notifications (employee_id) where read_at is null and dismissed_at is null;