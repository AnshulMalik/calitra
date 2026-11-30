-- Multilingual content, step 1 of 2: per-field language maps.
--
-- Translatable text is stored as a jsonb map per field, {"en": "...", "ja": "...", ...},
-- with translation_meta recording, per field, the language it was written in and
-- which other languages were corrected by hand:
--   {"name": {"src": "en", "hand": ["ja"]}}
-- Languages are rows in public.locales, so adding one is data, not a schema change.
-- The old per-language columns (name_en, name_ja, ...) are dropped in step 2, after
-- the code stops using them.

create table public.locales (
  code text primary key,
  created_at timestamptz not null default now()
);
insert into public.locales (code) values ('en'), ('ja');
alter table public.locales enable row level security;
create policy locales_select on public.locales for select to anon, authenticated using (true);

-- Language codes reference public.locales instead of hard-coded CHECK lists.
alter table public.labs drop constraint labs_default_language_check;
alter table public.labs add constraint labs_default_language_fkey foreign key (default_language) references public.locales (code);
alter table public.users drop constraint users_preferred_language_check;
alter table public.users add constraint users_preferred_language_fkey foreign key (preferred_language) references public.locales (code);
alter table public.bookings drop constraint bookings_purpose_lang_check;
alter table public.bookings add constraint bookings_purpose_lang_fkey foreign key (purpose_lang) references public.locales (code);

-- Builds {"en": a, "ja": b} without null entries.
create or replace function public.i18n_map(en text, ja text) returns jsonb
language sql immutable as $$
  select jsonb_strip_nulls(jsonb_build_object('en', nullif(btrim(en), ''), 'ja', nullif(btrim(ja), '')))
$$;

-- labs
alter table public.labs add column name jsonb not null default '{}', add column dept jsonb not null default '{}';
update public.labs set name = public.i18n_map(name_en, name_ja), dept = public.i18n_map(dept_en, dept_ja);

-- equipment
alter table public.equipment
  add column name jsonb not null default '{}',
  add column description jsonb not null default '{}',
  add column usage_notes jsonb not null default '{}',
  add column area jsonb not null default '{}',
  add column location jsonb not null default '{}',
  add column maintenance_note jsonb not null default '{}';
update public.equipment set
  name = public.i18n_map(name_en, name_ja),
  description = public.i18n_map(description_en, description_ja),
  usage_notes = public.i18n_map(usage_notes_en, usage_notes_ja),
  area = public.i18n_map(area_en, area_ja),
  location = public.i18n_map(location_en, location_ja),
  maintenance_note = public.i18n_map(maintenance_note_en, maintenance_note_ja);
-- Old meta was {"field": "<auto-translated lang>"}; the source is the other language.
-- Fields without meta were entered in both languages by hand; treat English as the source.
update public.equipment e set translation_meta = coalesce((
  select jsonb_object_agg(f, case
           when e.translation_meta ? f then jsonb_build_object('src', case e.translation_meta->>f when 'ja' then 'en' else 'ja' end, 'hand', '[]'::jsonb)
           else jsonb_build_object('src', 'en', 'hand', '["ja"]'::jsonb) end)
  from unnest(array['name','description','usage_notes','area','location','maintenance_note']) f
), '{}');
alter table public.equipment drop constraint equipment_check1; -- coalesce(name_en, name_ja) is not null
alter table public.equipment add constraint equipment_name_present check (name <> '{}'::jsonb);

-- users: `name` stays the name exactly as typed (sorting, fallback); name_i18n holds
-- its rendering in each language (the typed one included).
alter table public.users add column name_i18n jsonb not null default '{}';
update public.users set name_i18n = public.i18n_map(name, name_ja);
update public.users u set translation_meta = jsonb_build_object('name', jsonb_build_object(
  'src', case when u.name_ja is not null and u.preferred_language = 'ja' then 'ja' else 'en' end,
  'hand', case when u.name_ja is not null then '["en","ja"]'::jsonb else '[]'::jsonb end));
update public.users set name = name_ja where name_ja is not null and preferred_language = 'ja';

-- The booking rules guard time, status, instrument and owner; run them only when one of
-- those changes, so data-only updates (translations, migrations) aren't blocked.
drop trigger bookings_validate on public.bookings;
create trigger bookings_validate
  before insert or update of time_range, status, equipment_id, user_id, lab_id on public.bookings
  for each row execute function public.bookings_validate();

-- bookings: purpose_note stays as written (in purpose_lang); purpose_i18n holds the
-- translations into the other languages.
alter table public.bookings add column purpose_i18n jsonb not null default '{}';
update public.bookings set purpose_i18n = jsonb_build_object(case purpose_lang when 'ja' then 'en' else 'ja' end, purpose_translated)
where purpose_translated is not null;
