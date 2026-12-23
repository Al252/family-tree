import { describe, expect, it } from "vitest";
import { ease } from "@/lib/backdrop";
import { ringPoint, ringRadii } from "@/lib/patterns";

describe("rings", () => {
  it("only ever grow outwards, and never touch the next one", () => {
    const radii = ringRadii();
    for (let i = 1; i < radii.length; i++)
      for (let s = 0; s < 72; s++) {
        const angle = (s / 72) * Math.PI * 2;
        expect(Math.hypot(...ringPoint(radii[i], i, angle))).toBeGreaterThan(Math.hypot(...ringPoint(radii[i - 1], i - 1, angle)) + 4);
      }
  });
  it("follow the tree closely at first, and never far enough to uncover the screen", () => {
    expect(ease(10, 170)).toBeCloseTo(10, 1);
    expect(ease(90000, 170)).toBeLessThanOrEqual(170);
  });
  it("cover a large screen", () => expect(ringRadii().at(-1)).toBeGreaterThan(1300));
});
