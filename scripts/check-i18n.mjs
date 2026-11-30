// I18N-1: fail the build if a translation key or ICU placeholder is missing
// in either language. Also rejects ASCII apostrophes, which ICU treats as an
// escape character (use ’ instead).
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve('messages');
// Every messages/<locale>/ folder must have the same files, keys and placeholders.
const langs = fs.readdirSync(dir).filter((d) => fs.statSync(path.join(dir, d)).isDirectory()).sort();
const files = new Set(langs.flatMap(l => fs.readdirSync(path.join(dir, l))));
const problems = [];

function flatten(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object') flatten(v, key, out);
    else out[key] = String(v);
  }
  return out;
}
const placeholders = s => [...s.matchAll(/\{(\w+)/g)].map(m => m[1]).sort().join(',');

const seen = {};
for (const file of files) {
  const flat = {};
  for (const l of langs) {
    const p = path.join(dir, l, file);
    if (!fs.existsSync(p)) { problems.push(`${l}/${file} is missing`); continue; }
    flat[l] = flatten(JSON.parse(fs.readFileSync(p, 'utf8')));
  }
  if (langs.some((l) => !flat[l])) continue;
  const keys = new Set(langs.flatMap((l) => Object.keys(flat[l])));
  const [base, ...rest] = langs;
  for (const k of keys) {
    for (const l of langs) {
      if (!(k in flat[l])) problems.push(`${l}/${file}: missing key "${k}"`);
      else if (flat[l][k].includes("'")) problems.push(`${l}/${file}: "${k}" contains an ASCII apostrophe; use ’`);
    }
    for (const l of rest) {
      if (k in flat[base] && k in flat[l] && placeholders(flat[base][k]) !== placeholders(flat[l][k])) {
        problems.push(`${file}: "${k}" placeholders differ (${base}: ${placeholders(flat[base][k])} / ${l}: ${placeholders(flat[l][k])})`);
      }
    }
    const top = k.split('.')[0];
    if (seen[top] && seen[top] !== file) problems.push(`namespace "${top}" defined in both ${seen[top]} and ${file}`);
    seen[top] = file;
  }
}

if (problems.length) {
  console.error(`i18n check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log(`i18n check passed (${files.size} files, ${langs.join('/')} in sync).`);
