-- =====================================================================
-- ShiftPilot · Step 24A · Rate limits for public pages
-- =====================================================================
-- Pages that work without logging in (login, sign-up, forgot password, join, calendar link,
-- unsubscribe) can be hammered by bots. The server counts requests per "bucket" in short
-- time windows and refuses when there are too many.
--   bucket = what + who, e.g. "login:3f9a…" (the app sends a HASH of the IP, never the IP itself)
-- Only the server (service role) can use this. Old windows are cleaned up by themselves.

create table public.rate_limits (
  bucket       text        not null check (char_length(bucket) between 3 and 200),
  window_start timestamptz not null,
  hits         int         not null default 0,
  primary key (bucket, window_start)
);
alter table public.rate_limits enable row level security;   -- no policies: nobody but the server
revoke all on public.rate_limits from public, anon, authenticated;

-- Counts one request. Returns true when it's allowed, false when the limit is reached.
--   max_hits    how many requests are allowed …
--   per_seconds … in this many seconds (a fixed window, e.g. 10 per 600 s)
create or replace function public.hit_rate_limit(bucket_key text, max_hits int, per_seconds int)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  win  timestamptz;
  used int;
begin
  if bucket_key is null or max_hits < 1 or per_seconds < 1 then
    return false;
  end if;
  win := to_timestamp(floor(extract(epoch from now()) / per_seconds) * per_seconds);

  insert into public.rate_limits as r (bucket, window_start, hits)
  values (left(bucket_key, 200), win, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into used;

  -- now and then, forget windows older than a day
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '1 day';
  end if;

  return used <= max_hits;
end;
$$;

revoke execute on function public.hit_rate_limit(text, int, int) from public, anon, authenticated;
grant  execute on function public.hit_rate_limit(text, int, int) to service_role;