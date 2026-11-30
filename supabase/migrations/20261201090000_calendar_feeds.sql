-- Personal calendar feeds: a private link (webcal/.ics) a person adds to Google,
-- Outlook or Apple Calendar to see their own bookings there.
-- The secret lives in its own table so lab-mates, who can read public.users,
-- never see it. Only its owner can read or change it; the feed itself is served
-- with the service role after looking the token up.
create table public.calendar_feeds (
  user_id uuid primary key references public.users (id) on delete cascade,
  token text not null unique check (length(token) >= 32),
  created_at timestamptz not null default now()
);

alter table public.calendar_feeds enable row level security;

create policy calendar_feeds_select on public.calendar_feeds for select to authenticated
  using (user_id = auth.uid());
create policy calendar_feeds_insert on public.calendar_feeds for insert to authenticated
  with check (user_id = auth.uid());
create policy calendar_feeds_update on public.calendar_feeds for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy calendar_feeds_delete on public.calendar_feeds for delete to authenticated
  using (user_id = auth.uid());
