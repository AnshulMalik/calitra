/**
 * Write-once, translate-once multilingual text fields.
 *
 * Each translatable field is a jsonb map, {"en": "...", "ja": "...", ...}, with
 * row.translation_meta[field] = { src, hand }:
 *   src  — the language the text was originally written in
 *   hand — languages a person corrected by hand
 *
 * People only ever see and edit their own language (the editor's locale):
 *  - New field, or the editor writes in the source language: their text becomes
 *    the source and is machine-translated into every other language once.
 *    Older hand corrections are dropped (they translated the old text).
 *  - Editor writes in a different language: a hand correction of that language
 *    only. The original and the other languages are untouched.
 *  - Clearing the source clears the field; clearing a correction falls back to
 *    the source text for that language.
 * Unchanged text is never re-sent to the translator.
 */
import { LOCALES, type Locale } from "@/i18n/locales";
import type { FieldMeta, I18nMap } from "./content";

export type FieldSpec = { key: string; column: string; multiline?: boolean };
export type Translator = (texts: string[], from: Locale, to: Locale) => Promise<string[] | null>;
type Meta = Record<string, FieldMeta>;

const norm = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const asMap = (v: unknown): I18nMap => (v && typeof v === "object" && !Array.isArray(v) ? { ...(v as I18nMap) } : {});

type Job = { spec: FieldSpec; text: string; from: Locale };

export async function resolveI18n(
  input: Record<string, unknown>,
  fields: FieldSpec[],
  current: Record<string, unknown> | null,
  editor: Locale,
  translate: Translator,
): Promise<{ patch: Record<string, I18nMap>; meta: Meta; untranslated: string[]; sourceChanged: string[] }> {
  const meta: Meta = { ...(asMap(current?.translation_meta) as unknown as Meta) };
  const patch: Record<string, I18nMap> = {};
  const jobs: Job[] = [];
  const sourceChanged: string[] = [];

  for (const spec of fields) {
    if (!(spec.key in input)) continue;
    const text = norm(input[spec.key]);
    const map = asMap(current?.[spec.column]);
    if (text === norm(map[editor])) continue; // unchanged in the editor's language

    const fm = meta[spec.key] ?? {};
    const isSource = !fm.src || fm.src === editor || !norm(map[fm.src]);

    if (isSource) {
      sourceChanged.push(spec.key);
      if (!text) {
        patch[spec.column] = {};
        delete meta[spec.key];
      } else {
        patch[spec.column] = { [editor]: text };
        meta[spec.key] = { src: editor, hand: [] };
        jobs.push({ spec, text, from: editor });
      }
    } else {
      const hand = new Set(fm.hand ?? []);
      if (text) {
        map[editor] = text;
        hand.add(editor);
      } else {
        delete map[editor];
        hand.delete(editor);
      }
      patch[spec.column] = map;
      meta[spec.key] = { src: fm.src, hand: [...hand] };
    }
  }

  // Translate every new source text into every other language, one request per
  // (source, target) pair. Multi-line fields go line by line to keep their shape.
  const untranslated = new Set<string>();
  for (const from of LOCALES) {
    const batch = jobs.filter((j) => j.from === from);
    if (!batch.length) continue;
    const pieces: string[] = [];
    const spans = batch.map((j) => {
      const lines = j.spec.multiline ? j.text.split("\n") : [j.text];
      const start = pieces.length;
      pieces.push(...lines);
      return { start, count: lines.length };
    });
    const nonEmpty = pieces.map((p, i) => [p, i] as const).filter(([p]) => p.trim());
    for (const to of LOCALES) {
      if (to === from) continue;
      const out = await translate(nonEmpty.map(([p]) => p), from, to);
      batch.forEach((j, n) => {
        if (!out) {
          untranslated.add(j.spec.key); // readers fall back to the source language
          return;
        }
        const translated = [...pieces];
        nonEmpty.forEach(([, i], k) => (translated[i] = out[k]));
        const { start, count } = spans[n];
        const value = translated.slice(start, start + count).join("\n").trim();
        if (value) patch[j.spec.column][to] = value;
      });
    }
  }

  return { patch, meta, untranslated: [...untranslated], sourceChanged };
}

export const EQUIPMENT_TEXT_FIELDS: FieldSpec[] = [
  { key: "name", column: "name" },
  { key: "description", column: "description", multiline: true },
  { key: "usage_notes", column: "usage_notes", multiline: true },
  { key: "area", column: "area" },
  { key: "location", column: "location" },
  { key: "maintenance_note", column: "maintenance_note", multiline: true },
];

/** A user's name: typed once, rendered per language in users.name_i18n. */
export const USER_TEXT_FIELDS: FieldSpec[] = [{ key: "name", column: "name_i18n" }];
