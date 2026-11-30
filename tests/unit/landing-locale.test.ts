import { describe, expect, it } from "vitest";
import { fromAcceptLanguage, landingLocale } from "@/i18n/locales";

describe("landing page language", () => {
  it("uses the visitor's own choice first", () => {
    expect(landingLocale({ chosen: "en", acceptLanguage: "ja-JP", country: "JP" })).toBe("en");
    expect(landingLocale({ chosen: "ja", acceptLanguage: "en-US", country: "US" })).toBe("ja");
  });
  it("then the device language", () => {
    expect(landingLocale({ acceptLanguage: "ja-JP,ja;q=0.9,en;q=0.8" })).toBe("ja");
    expect(landingLocale({ acceptLanguage: "en-GB,en;q=0.9", country: "JP" })).toBe("en");
    expect(landingLocale({ acceptLanguage: "ko-KR,ko;q=0.9,ja;q=0.5" })).toBe("ja");
  });
  it("then the location, for devices in neither language", () => {
    expect(landingLocale({ acceptLanguage: "ko-KR", country: "JP" })).toBe("ja");
    expect(landingLocale({ acceptLanguage: "ko-KR", country: "KR" })).toBe("en");
  });
  it("falls back to English", () => {
    expect(landingLocale({})).toBe("en");
    expect(landingLocale({ chosen: "fr" })).toBe("en");
  });
  it("reads Accept-Language by weight", () => {
    expect(fromAcceptLanguage("en;q=0.4, ja;q=0.9")).toBe("ja");
    expect(fromAcceptLanguage("")).toBeUndefined();
  });
});
