import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { LOCALES, LOCALE_NAMES, LOCALE_SHORT } from "@/i18n/locales";
import { sql } from "./helpers";

it("the locale config, message folders and database languages agree", async () => {
  const dirs = fs.readdirSync(path.resolve("messages")).filter((d) => fs.statSync(path.resolve("messages", d)).isDirectory());
  expect([...dirs].sort()).toEqual([...LOCALES].sort());
  const rows = await sql<{ code: string }>("select code from public.locales");
  expect(rows.map((r) => r.code).sort()).toEqual([...LOCALES].sort());
  for (const l of LOCALES) {
    expect(LOCALE_NAMES[l]).toBeTruthy();
    expect(LOCALE_SHORT[l]).toBeTruthy();
  }
});
