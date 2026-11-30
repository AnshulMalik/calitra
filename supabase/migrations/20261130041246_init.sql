-- Lab Equipment Booking — MVP schema
-- Every table carries lab_id so more labs can be added without a migration.
-- All timestamps are stored in UTC; display uses labs.timezone.
-- Business errors are raised with errcode P0001 and the message set to an
-- error code (e.g. BOOKING_TOO_LONG); the API passes the code to the client,
-- which renders the translated message (I18N-12).

create extension if not exists btree_gist;

-- ─── labs ────────────────────────────────────────────────────────────────
create table public.labs (
  id uuid primary key default gen_random_uuid(),
  name_en text not null,
  name_ja text,
  dept_en text,
  dept_ja text,
  timezone text not null default 'Asia/Tokyo',
  default_language text not null default 'ja' check (default_language in ('en', 'ja')),
  created_at timestamptz not null default now()
);

-- ─── users ───────────────────────────────────────────────────────────────
-- id is the Supabase auth user id. Admins create both (no self-signup).
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  lab_id uuid not null references public.labs (id),
  email text not null,
  name text not null,                -- display name in Latin script
  name_ja text,                      -- optional Japanese-script name
  name_furigana text,                -- optional, used for sorting in Japanese mode
  role text not null default 'member' check (role in ('admin', 'member')),
  preferred_language text not null default 'ja' check (preferred_language in ('en', 'ja')),
  week_start text not null default 'mon' check (week_start in ('mon', 'sun')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (lab_id, email)
);
create index users_lab_idx on public.users (lab_id);

-- ─── equipment ───────────────────────────────────────────────────────────
create table public.equipment (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs (id),
  code text not null,                -- short label, e.g. SEM, GB-1
  model text,
  name_en text,
  name_ja text,
  description_en text,
  description_ja text,
  usage_notes_en text,               -- one note per line
  usage_notes_ja text,
  area_en text,                      -- grouping used by the location filter, e.g. "Basement B1"
  area_ja text,
  location_en text,                  -- e.g. "Bldg 3 · Rm B1-04"
  location_ja text,
  photo_url text,
  min_slot_minutes int not null default 30 check (min_slot_minutes > 0),
  max_slot_minutes int not null default 240,
  slot_step_minutes int not null default 30 check (slot_step_minutes in (5, 10, 15, 20, 30, 60)),
  advance_days int check (advance_days is null or advance_days > 0),
  status text not null default 'active' check (status in ('active', 'maintenance', 'inactive')),
  maintenance_until timestamptz,
  maintenance_note_en text,
  maintenance_note_ja text,
  qr_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_slot_minutes >= min_slot_minutes),
  check (coalesce(name_en, name_ja) is not null)
);
create index equipment_lab_idx on public.equipment (lab_id);

-- ─── bookings ────────────────────────────────────────────────────────────
create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  lab_id uuid not null references public.labs (id),
  equipment_id uuid not null references public.equipment (id),
  user_id uuid not null references public.users (id),
  time_range tstzrange not null,
  -- Read-only mirrors of the range bounds, for simple filtering and display.
  starts_at timestamptz generated always as (lower(time_range)) stored,
  ends_at timestamptz generated always as (upper(time_range)) stored,
  purpose_note text,
  status text not null default 'confirmed' check (status in ('confirmed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  -- Double-booking prevention: the database is the source of truth (FR-4.4).
  -- Half-open ranges, so 10:00–11:00 and 11:00–12:00 do not conflict.
  constraint no_overlapping_bookings exclude using gist (
    equipment_id with =,
    time_range with &&
  ) where (status = 'confirmed')
);
create index bookings_user_idx on public.bookings (user_id, starts_at);
create index bookings_lab_idx on public.bookings (lab_id, starts_at);

-- ─── helpers (security definer so RLS policies can call them) ─────────────
create or replace function public.my_lab() returns uuid
language sql stable security definer set search_path = public as $$
  select lab_id from public.users where id = auth.uid() and is_active
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from public.users where id = auth.uid() and is_active), false)
$$;

create or replace function public.raise_code(code text) returns void
language plpgsql as $$
begin
  raise exception using message = code, errcode = 'P0001';
end $$;

-- ─── booking validation (FR-4.3, FR-4.5, FR-4.6, FR-2.2) ──────────────────
create or replace function public.bookings_validate() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  eq public.equipment;
  tz text;
  s timestamptz := lower(new.time_range);
  e timestamptz := upper(new.time_range);
  now_ts timestamptz := now();
  mins numeric;
  s_local timestamp;
  e_local timestamp;
begin
  if s is null or e is null or e <= s then
    perform raise_code('BOOKING_INVALID_RANGE');
  end if;
  new.time_range := tstzrange(s, e, '[)');

  select * into eq from public.equipment where id = new.equipment_id;
  if not found then perform raise_code('NOT_FOUND'); end if;
  select timezone into tz from public.labs where id = eq.lab_id;
  new.lab_id := eq.lab_id;
  new.updated_at := now_ts;

  if tg_op = 'UPDATE' then
    if new.equipment_id <> old.equipment_id or new.user_id <> old.user_id or new.lab_id <> old.lab_id then
      perform raise_code('BOOKING_IMMUTABLE');
    end if;
    if old.status = 'cancelled' then perform raise_code('BOOKING_CANCELLED'); end if;
    if upper(old.time_range) <= now_ts then perform raise_code('BOOKING_ENDED'); end if;

    if new.status = 'cancelled' then
      -- A booking that has started is ended early instead of cancelled.
      if lower(old.time_range) <= now_ts then perform raise_code('BOOKING_STARTED'); end if;
      new.time_range := old.time_range;
      new.cancelled_at := now_ts;
      return new;
    end if;

    if lower(old.time_range) <= now_ts then
      -- Started: may only be ended early (FR-4.6), never moved.
      if s <> lower(old.time_range) or e > upper(old.time_range) then
        perform raise_code('BOOKING_STARTED');
      end if;
      if e < now_ts - interval '1 minute' then perform raise_code('BOOKING_IN_PAST'); end if;
      return new;
    end if;

    -- Only the note changed: rule changes apply to new bookings only (FR-2.2).
    if new.time_range = old.time_range then return new; end if;
  end if;

  if new.status <> 'confirmed' then perform raise_code('BOOKING_INVALID_STATUS'); end if;
  if eq.status = 'inactive' then perform raise_code('EQUIPMENT_INACTIVE'); end if;
  if eq.status = 'maintenance' and (eq.maintenance_until is null or s < eq.maintenance_until) then
    perform raise_code('EQUIPMENT_MAINTENANCE');
  end if;
  -- The slot that is already running may still be booked ("use it now").
  if s <= now_ts - make_interval(mins => eq.slot_step_minutes) then
    perform raise_code('BOOKING_IN_PAST');
  end if;

  mins := extract(epoch from (e - s)) / 60;
  if mins < eq.min_slot_minutes then perform raise_code('BOOKING_TOO_SHORT'); end if;
  if mins > eq.max_slot_minutes then perform raise_code('BOOKING_TOO_LONG'); end if;

  s_local := s at time zone tz;
  e_local := e at time zone tz;
  if (extract(hour from s_local) * 60 + extract(minute from s_local))::int % eq.slot_step_minutes <> 0
     or extract(second from s_local) <> 0
     or (extract(hour from e_local) * 60 + extract(minute from e_local))::int % eq.slot_step_minutes <> 0
     or extract(second from e_local) <> 0 then
    perform raise_code('BOOKING_MISALIGNED');
  end if;

  if eq.advance_days is not null and s > now_ts + make_interval(days => eq.advance_days) then
    perform raise_code('BOOKING_TOO_FAR_AHEAD');
  end if;

  return new;
end $$;

create trigger bookings_validate
  before insert or update on public.bookings
  for each row execute function public.bookings_validate();

-- ─── equipment updated_at ─────────────────────────────────────────────────
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger equipment_touch before update on public.equipment
  for each row execute function public.touch_updated_at();

-- ─── user guards (FR-1.3, FR-6.4) ─────────────────────────────────────────
create or replace function public.users_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Members may edit only their own profile preferences.
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.lab_id is distinct from old.lab_id then
      perform raise_code('FORBIDDEN');
    end if;
  end if;

  -- The last active admin of a lab cannot be demoted or deactivated.
  if old.role = 'admin' and old.is_active and (new.role <> 'admin' or not new.is_active) then
    perform 1 from public.labs where id = old.lab_id for update;  -- serialize concurrent demotions
    if not exists (
      select 1 from public.users
      where lab_id = old.lab_id and role = 'admin' and is_active and id <> old.id
    ) then
      perform raise_code('LAST_ADMIN');
    end if;
  end if;
  return new;
end $$;

create trigger users_guard before update on public.users
  for each row execute function public.users_guard();

-- ─── row-level security (NFR-4) ───────────────────────────────────────────
alter table public.labs enable row level security;
alter table public.users enable row level security;
alter table public.equipment enable row level security;
alter table public.bookings enable row level security;

create policy labs_select on public.labs for select to authenticated
  using (id = public.my_lab());
create policy labs_update on public.labs for update to authenticated
  using (id = public.my_lab() and public.is_admin());

create policy users_select on public.users for select to authenticated
  using (lab_id = public.my_lab());
create policy users_insert on public.users for insert to authenticated
  with check (lab_id = public.my_lab() and public.is_admin());
create policy users_update on public.users for update to authenticated
  using (lab_id = public.my_lab() and (public.is_admin() or id = auth.uid()))
  with check (lab_id = public.my_lab() and (public.is_admin() or id = auth.uid()));

create policy equipment_select on public.equipment for select to authenticated
  using (lab_id = public.my_lab());
create policy equipment_insert on public.equipment for insert to authenticated
  with check (lab_id = public.my_lab() and public.is_admin());
create policy equipment_update on public.equipment for update to authenticated
  using (lab_id = public.my_lab() and public.is_admin())
  with check (lab_id = public.my_lab() and public.is_admin());

create policy bookings_select on public.bookings for select to authenticated
  using (lab_id = public.my_lab());
create policy bookings_insert on public.bookings for insert to authenticated
  with check (lab_id = public.my_lab() and (user_id = auth.uid() or public.is_admin()));
create policy bookings_update on public.bookings for update to authenticated
  using (lab_id = public.my_lab() and (user_id = auth.uid() or public.is_admin()))
  with check (lab_id = public.my_lab() and (user_id = auth.uid() or public.is_admin()));
-- No delete policies: nothing is hard-deleted from the UI.

-- ─── equipment photos (public read, admin write) ──────────────────────────
insert into storage.buckets (id, name, public)
values ('equipment-photos', 'equipment-photos', true)
on conflict (id) do nothing;

create policy equipment_photos_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'equipment-photos' and public.is_admin());
create policy equipment_photos_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'equipment-photos' and public.is_admin());
