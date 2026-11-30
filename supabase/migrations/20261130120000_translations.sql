-- One-time machine translation of user-entered text (EN ↔ JA).
-- Text is typed once in either language; on save the server translates it into
-- the other language and stores both. translation_meta records which language
-- column of a field was machine-translated: {"name": "ja"} means name_ja is an
-- auto translation of name_en. A field absent from the map was written by a person
-- in both languages (or has only one language).

alter table public.equipment add column translation_meta jsonb not null default '{}';
alter table public.users add column translation_meta jsonb not null default '{}';

-- Booking notes: kept as written, plus a translation for viewers using the other language.
alter table public.bookings
  add column purpose_lang text check (purpose_lang in ('en', 'ja')),
  add column purpose_translated text;
