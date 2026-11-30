import { describe, expect, it, vi } from "vitest";
import { EQUIPMENT_TEXT_FIELDS as F, USER_TEXT_FIELDS, resolveI18n } from "@/lib/i18n-fields";

const fake = vi.fn(async (texts: string[], _from: string, to: string) => texts.map((t) => `${t}→${to}`));
const failing = async () => null;

describe("resolveI18n", () => {
  it("translates new text from the editor's language into the others", async () => {
    const r = await resolveI18n({ name: "管状炉", description: "最高1100 °C" }, F, null, "ja", fake);
    expect(r.patch).toEqual({ name: { ja: "管状炉", en: "管状炉→en" }, description: { ja: "最高1100 °C", en: "最高1100 °C→en" } });
    expect(r.meta).toEqual({ name: { src: "ja", hand: [] }, description: { src: "ja", hand: [] } });
  });

  it("uses the editor's language, not the script (an English admin may type a code name)", async () => {
    const r = await resolveI18n({ name: "SEM 観察室" }, F, null, "en", fake);
    expect(r.meta.name.src).toBe("en");
  });

  it("translates multi-line notes line by line", async () => {
    const r = await resolveI18n({ usage_notes: "Gas on first.\n\nCeramic only." }, F, null, "en", fake);
    expect(r.patch.usage_notes.ja).toBe("Gas on first.→ja\n\nCeramic only.→ja");
  });

  it("skips unchanged text without calling the translator", async () => {
    fake.mockClear();
    const cur = { name: { en: "Tube furnace", ja: "管状炉" }, translation_meta: { name: { src: "en", hand: ["ja"] } } };
    const r = await resolveI18n({ name: "Tube furnace" }, F, cur, "en", fake);
    expect(fake).not.toHaveBeenCalled();
    expect(r.patch).toEqual({});
  });

  it("the author's edit re-translates everything and drops stale hand corrections", async () => {
    const cur = { name: { en: "Tube furnace", ja: "管状炉" }, translation_meta: { name: { src: "en", hand: ["ja"] } } };
    const r = await resolveI18n({ name: "Tube furnace 2" }, F, cur, "en", fake);
    expect(r.patch.name).toEqual({ en: "Tube furnace 2", ja: "Tube furnace 2→ja" });
    expect(r.meta.name).toEqual({ src: "en", hand: [] });
    expect(r.sourceChanged).toEqual(["name"]);
  });

  it("someone else's edit corrects only their language and keeps the original", async () => {
    fake.mockClear();
    const cur = { name: { en: "Tube furnace", ja: "チューブ炉" }, translation_meta: { name: { src: "en", hand: [] } } };
    const r = await resolveI18n({ name: "管状炉" }, F, cur, "ja", fake);
    expect(fake).not.toHaveBeenCalled();
    expect(r.patch.name).toEqual({ en: "Tube furnace", ja: "管状炉" });
    expect(r.meta.name).toEqual({ src: "en", hand: ["ja"] });
    expect(r.sourceChanged).toEqual([]);
  });

  it("clearing a correction falls back to the source; clearing the source clears the field", async () => {
    const cur = { description: { en: "x", ja: "y" }, translation_meta: { description: { src: "en", hand: ["ja"] } } };
    const a = await resolveI18n({ description: "" }, F, cur, "ja", fake);
    expect(a.patch.description).toEqual({ en: "x" });
    expect(a.meta.description).toEqual({ src: "en", hand: [] });
    const b = await resolveI18n({ description: "" }, F, cur, "en", fake);
    expect(b.patch.description).toEqual({});
    expect(b.meta.description).toBeUndefined();
  });

  it("an edit becomes the source when the recorded source text is missing", async () => {
    const cur = { area: { ja: "地下1階" }, translation_meta: { area: { src: "en", hand: [] } } };
    const r = await resolveI18n({ area: "地下1階 B" }, F, cur, "ja", fake);
    expect(r.meta.area.src).toBe("ja");
  });

  it("saves the original only when translation is unavailable", async () => {
    const r = await resolveI18n({ name: "管状炉" }, F, null, "ja", failing);
    expect(r.patch.name).toEqual({ ja: "管状炉" });
    expect(r.untranslated).toEqual(["name"]);
  });

  it("maps user names onto name_i18n", async () => {
    const r = await resolveI18n({ name: "鈴木 美咲" }, USER_TEXT_FIELDS, null, "ja", fake);
    expect(r.patch).toEqual({ name_i18n: { ja: "鈴木 美咲", en: "鈴木 美咲→en" } });
  });
});
