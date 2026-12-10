-- =====================================================================
-- ShiftPilot · Step 13C · Saved assistant conversations
-- =====================================================================
-- Each question and answer is saved, so the chat is still there after a refresh.
-- - Everyone sees ONLY their own messages (not HR, not the owner).
-- - "New chat" starts a new conversation_id; old messages are not deleted by it,
--   so the rate limit (messages in the last 5 minutes) can't be reset by the user.
-- - Messages are kept for 30 days, then deleted (they can mention illness etc.).

create table public.assistant_messages (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null,
  employee_id      uuid not null,
  conversation_id  uuid not null,
  message_id       text not null check (char_length(message_id) between 1 and 100),
  role             text not null check (role in ('user', 'assistant')),
  parts            jsonb not null check (jsonb_typeof(parts) = 'array' and pg_column_size(parts) < 200000),
  route            text check (route in ('time_off', 'policy', 'both', 'other')),  -- which agent answered
  created_at       timestamptz not null default now(),
  unique (employee_id, message_id),
  foreign key (employee_id, company_id) references public.employees (id, company_id) on delete cascade
);

create index assistant_messages_conversation_idx on public.assistant_messages (employee_id, conversation_id, created_at);
create index assistant_messages_recent_idx       on public.assistant_messages (employee_id, created_at desc);

alter table public.assistant_messages enable row level security;

create policy "Own assistant messages" on public.assistant_messages for select to authenticated
  using (employee_id = (select private.my_employee_id()));

create policy "Save own assistant messages" on public.assistant_messages for insert to authenticated
  with check (employee_id = (select private.my_employee_id()) and company_id = (select private.my_company_id()));

-- Only messages older than 30 days can be deleted (the clean-up). Recent ones stay,
-- so deleting can't be used to get around the rate limit.
create policy "Delete own old assistant messages" on public.assistant_messages for delete to authenticated
  using (employee_id = (select private.my_employee_id()) and created_at < now() - interval '30 days');

revoke update on public.assistant_messages from authenticated;  -- saved messages are never edited
revoke all on public.assistant_messages from anon;