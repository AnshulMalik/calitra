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
  for (const [k, v] of Object.entries(strings[l])) if (typeof v === "string" && v.includes('"')) problems.push(`${l}.json "${k}" contains a double quote (breaks attributes)`);
}
// The feature tabs must match across languages: same tabs, same items, same status.
const shape = (l) => JSON.stringify((strings[l].features ?? []).map((t) => [t.id, t.items.map((i) => i[1])]));
for (const l of langs) if (shape(l) !== shape(langs[0])) problems.push(`${l}.json "features" doesn't match ${langs[0]}.json (tabs, item count or status)`);

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The feature tabs and their lists ("available now" first, then "coming soon"). */
function features(s) {
  const tabs = s.features.map((t, i) =>
    `        <button class="ftab-btn${i === 0 ? " active" : ""}" role="tab" id="tab-${t.id}" aria-controls="panel-${t.id}" aria-selected="${i === 0}" data-tab="${t.id}">${esc(t.label)}</button>`,
  ).join("\n");
  const panels = s.features.map((t, i) => {
    const li = ([text, soon]) => {
      const cls = soon ? "soon" : "available";
      const sr = soon ? s.comingSoon : s.availableNow;
      return `          <li class="flist-item"><span class="fbadge ${cls}"><span class="sr-only">${sr}: </span></span>${esc(text)}</li>`;
    };
    const now = t.items.filter((i) => !i[1]).map(li).join("\n");
    const next = t.items.filter((i) => i[1]).map(li).join("\n");
    return `      <div class="ftab-panel${i === 0 ? " active" : ""}" id="panel-${t.id}" data-panel="${t.id}" role="tabpanel" aria-labelledby="tab-${t.id}"${i === 0 ? "" : " hidden"}>
        <ul class="flist">
${now}
        </ul>${next ? `
        <p class="flist-sub">${esc(s.comingSoon)}</p>
        <ul class="flist flist-soon">
${next}
        </ul>` : ""}
      </div>`;
  }).join("\n\n");
  return { featureTabs: tabs, featurePanels: panels };
}

fs.mkdirSync(out, { recursive: true });
for (const l of langs) {
  const vars = {
    ...strings[l],
    fontsUrl: FONTS[l] ?? FONTS.en,
    ...features(strings[l]),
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
