// Fills gaps in multilingual content. Safe to re-run.
//  1. Copies each user's language onto their auth identity (the sign-in email reads it).
//  2. With GOOGLE_TRANSLATE_API_KEY set: machine-translates every text field that is
//     missing a language, from the language it was written in. Run it after adding a
//     language to src/i18n/locales.ts / public.locales, or after saving content while
//     translation was unavailable. Hand corrections and existing translations are kept.
// Usage: npm run i18n:backfill
import { config } from 'dotenv';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';

config({ path: ['.env.local', '.env'], quiet: true });
const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const KEY = process.env.GOOGLE_TRANSLATE_API_KEY;

async function translate(texts, from, to) {
  const res = await fetch('https://translation.googleapis.com/language/translate/v2', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-goog-api-key': KEY },
    body: JSON.stringify({ q: texts, source: from, target: to, format: 'text' }),
  });
  if (!res.ok) throw new Error(`Google Translate ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return (await res.json()).data.translations.map((t) => t.translatedText);
}
async function translateField(text, from, to, multiline) {
  if (!multiline) return (await translate([text], from, to))[0];
  const lines = text.split('\n');
  const idx = lines.map((l, i) => [l, i]).filter(([l]) => l.trim());
  const out = await translate(idx.map(([l]) => l), from, to);
  idx.forEach(([, i], k) => (lines[i] = out[k]));
  return lines.join('\n');
}

async function main() {
  await db.connect();
  const locales = (await db.query('select code from public.locales order by code')).rows.map((r) => r.code);

  // 1. auth metadata
  const users = (await db.query('select id, preferred_language from public.users')).rows;
  for (const u of users) {
    const { error } = await admin.auth.admin.updateUserById(u.id, { user_metadata: { lang: u.preferred_language } });
    if (error) console.error(`user ${u.id}: ${error.message}`);
  }
  console.log(`Synced sign-in email language for ${users.length} users.`);

  if (!KEY) {
    console.log('GOOGLE_TRANSLATE_API_KEY not set: skipping translation of missing languages.');
    return;
  }

  // 2. missing translations
  const tables = [
    { table: 'equipment', fields: { name: false, description: true, usage_notes: true, area: false, location: false, maintenance_note: true } },
    { table: 'users', fields: { name_i18n: false }, metaKey: { name_i18n: 'name' } },
  ];
  let filled = 0;
  for (const { table, fields, metaKey = {} } of tables) {
    const rows = (await db.query(`select id, translation_meta, ${Object.keys(fields).join(', ')} from public.${table}`)).rows;
    for (const row of rows) {
      const patch = {};
      for (const [col, multiline] of Object.entries(fields)) {
        const map = row[col] ?? {};
        const src = row.translation_meta?.[metaKey[col] ?? col]?.src ?? Object.keys(map)[0];
        if (!src || !map[src]) continue;
        for (const to of locales) {
          if (map[to]) continue;
          map[to] = await translateField(map[src], src, to, multiline);
          patch[col] = map;
          filled++;
        }
      }
      if (Object.keys(patch).length) {
        const sets = Object.keys(patch).map((c, i) => `${c} = $${i + 2}`).join(', ');
        await db.query(`update public.${table} set ${sets} where id = $1`, [row.id, ...Object.values(patch)]);
      }
    }
  }
  // booking notes: translations live in purpose_i18n, the original in purpose_note
  const notes = (await db.query("select id, purpose_note, purpose_lang, purpose_i18n from public.bookings where purpose_note is not null and purpose_lang is not null")).rows;
  for (const b of notes) {
    const map = b.purpose_i18n ?? {};
    let changed = false;
    for (const to of locales) {
      if (to === b.purpose_lang || map[to]) continue;
      map[to] = await translateField(b.purpose_note, b.purpose_lang, to, false);
      changed = true;
      filled++;
    }
    if (changed) await db.query('update public.bookings set purpose_i18n = $2 where id = $1', [b.id, map]);
  }
  console.log(`Filled ${filled} missing translations.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => db.end());
