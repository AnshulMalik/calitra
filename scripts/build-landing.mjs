#!/usr/bin/env node
/**
 * Builds the marketing page in every language from one template:
 *   landing/template.html + landing/<lang>.json  →  public/landing/<lang>.html
 * The proxy serves the right one at "/" (see src/proxy.ts).
 * Fails if a language is missing a key, or the template uses one that no file has.
 * Run: npm run landing (also runs before every build).
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dir = path.join(root, "landing");
const out = path.join(root, "public", "landing");
const template = fs.readFileSync(path.join(dir, "template.html"), "utf8");
const langs = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.replace(/\.json$/, "")).sort();

const FONTS = {
  en: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap",
  ja: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;700&display=swap",
};

const strings = Object.fromEntries(langs.map((l) => [l, JSON.parse(fs.readFileSync(path.join(dir, `${l}.json`), "utf8"))]));
const problems = [];
const allKeys = new Set(Object.values(strings).flatMap((s) => Object.keys(s)));
for (const l of langs) {
  for (const k of allKeys) if (!(k in strings[l])) problems.push(`${l}.json is missing "${k}"`);
  for (const [k, v] of Object.entries(strings[l])) if (v.includes('"')) problems.push(`${l}.json "${k}" contains a double quote (breaks attributes)`);
}

fs.mkdirSync(out, { recursive: true });
for (const l of langs) {
  const vars = {
    ...strings[l],
    fontsUrl: FONTS[l] ?? FONTS.en,
    // the current language in the switchers
    ...Object.fromEntries(langs.map((x) => [`current${x[0].toUpperCase()}${x.slice(1)}`, x === l ? ' aria-current="true"' : ""])),
  };
  const html = template.replace(/\{\{(\w+)\}\}/g, (m, k) => {
    if (!(k in vars)) problems.push(`template uses {{${k}}}, which ${l}.json doesn't define`);
    return vars[k] ?? m;
  });
  fs.writeFileSync(path.join(out, `${l}.html`), html);
}

if (problems.length) {
  console.error("Landing build failed:\n  " + [...new Set(problems)].join("\n  "));
  process.exit(1);
}
console.log(`Landing built: ${langs.map((l) => `public/landing/${l}.html`).join(", ")}`);
