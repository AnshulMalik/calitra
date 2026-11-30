import { describe, expect, it } from "vitest";
import { safeNext } from "@/lib/content";

describe("safeNext", () => {
  it("keeps in-app paths and query strings", () => {
    expect(safeNext("/operator")).toBe("/operator");
    expect(safeNext("/q/abc?from=sticker")).toBe("/q/abc?from=sticker");
  });
  it("sends anything off-site or missing to /", () => {
    expect(safeNext(null)).toBe("/");
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
  });
  it("drops punctuation picked up when a link is copied from a sentence", () => {
    expect(safeNext("/operator.")).toBe("/operator");
    expect(safeNext("/admin/equipment),")).toBe("/admin/equipment");
    expect(safeNext("/.")).toBe("/");
  });
});
