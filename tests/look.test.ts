import { describe, expect, it } from "vitest";
import { COLOURS, DEFAULT_LOOK, PATTERNS, glows, parseLook, writeLook, type Colour } from "@/lib/look";
import { sheets } from "@/lib/patterns";

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe("look", () => {
  it("reads back what it writes", () => {
    for (const p of PATTERNS)
      for (const c of [...COLOURS.map((x) => x.id), "h0", "h359"] as Colour[]) {
        const look = { pattern: p.id, colour: c };
        expect(parseLook(writeLook(look))).toEqual(look);
      }
    expect(parseLook(writeLook(DEFAULT_LOOK))).toEqual(DEFAULT_LOOK);
  });
  it("refuses anything else", () => {
    for (const bad of [null, undefined, 3, "", "rings", "rings.", "rings.h360", "rings.h-1", "rings.red", "rings.toString", "x.meadow", "rings.meadow.x", "rings.h1;color:red"])
      expect(parseLook(bad)).toBeNull();
  });
  it("keeps quiet text and links readable on every colour, light and dark", () => {
    const all = [...COLOURS.map((c) => c.id), ...Array.from({ length: 72 }, (_, i) => `h${i * 5}`)] as Colour[];
    for (const c of all) {
      const { light, dark } = glows(c);
      for (const g of light) for (const text of ["#5a5a60", "#176544"]) expect(contrast(text, g), `${text} on ${c} ${g}`).toBeGreaterThanOrEqual(4.5);
      for (const g of dark) for (const text of ["#a1a1a8", "#5cc795"]) expect(contrast(text, g), `${text} on ${c} ${g}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("patterns", () => {
  it.each(PATTERNS.map((p) => p.id).filter((p) => p !== "plain"))("%s covers the screen, with a sensible number of sheets", (p) => {
    const [w, h] = [1940, 1340];
    const all = sheets(p, w, h);
    expect(all.length).toBeGreaterThan(5);
    expect(all.length).toBeLessThan(900);
    const xs = all.flatMap((s) => s.points.map((q) => q[0]));
    const ys = all.flatMap((s) => s.points.map((q) => q[1]));
    expect(Math.min(...xs)).toBeLessThan(-w / 2);
    expect(Math.max(...xs)).toBeGreaterThan(w / 2);
    expect(Math.max(...ys)).toBeGreaterThan(h / 2);
    expect(Math.min(...all.map((s) => s.reach))).toBeLessThan(0.1);
  });
  it("plain is plain", () => expect(sheets("plain", 1000, 800)).toEqual([]));
});
