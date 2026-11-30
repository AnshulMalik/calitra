-- Multilingual content, step 2 of 2: the per-language columns are replaced by the
-- jsonb language maps added in 20261130130000_i18n_maps.sql.
alter table public.labs drop column name_en, drop column name_ja, drop column dept_en, drop column dept_ja;
alter table public.equipment
  drop column name_en, drop column name_ja,
  drop column description_en, drop column description_ja,
  drop column usage_notes_en, drop column usage_notes_ja,
  drop column area_en, drop column area_ja,
  drop column location_en, drop column location_ja,
  drop column maintenance_note_en, drop column maintenance_note_ja;
alter table public.users drop column name_ja;
alter table public.bookings drop column purpose_translated;
drop function public.i18n_map(text, text);
