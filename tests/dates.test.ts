import { describe, expect, it } from "vitest";
import { parseFuzzyDate, yearOf, lifeSpanLabel, inferLiving } from "@/lib/dates";

describe("parseFuzzyDate", () => {
  it.each([
    ["12 Mar 1981", "exact", "1981-03-12", "1981-03-12"],
    ["12 MAR 1981", "exact", "1981-03-12", "1981-03-12"],
    ["March 12, 1981", "exact", "1981-03-12", "1981-03-12"],
    ["1981-03-12", "exact", "1981-03-12", "1981-03-12"],
    ["12/03/1981", "exact", "1981-03-12", "1981-03-12"],
    ["Mar 1981", "exact", "1981-03-01", "1981-03-31"],
    ["Feb 1900", "exact", "1900-02-01", "1900-02-28"],
    ["1981", "exact", "1981-01-01", "1981-12-31"],
    ["abt 1890", "about", "1888-01-01", "1892-12-31"],
    ["c. 1890", "about", "1888-01-01", "1892-12-31"],
    ["bef 1900", "before", null, "1900-01-01"],
    ["after 1900", "after", "1900-12-31", null],
    ["bet 1850 and 1855", "between", "1850-01-01", "1855-12-31"],
    ["1850-1855", "between", "1850-01-01", "1855-12-31"],
  ])("%s", (input, q, start, end) => {
    expect(parseFuzzyDate(input)).toEqual({ qualifier: q, start, end });
  });

  it("rejects nonsense and impossible days", () => {
    expect(parseFuzzyDate("")).toBeNull();
    expect(parseFuzzyDate("sometime in spring")).toBeNull();
    expect(parseFuzzyDate("31 Feb 1900")).toBeNull();
  });
});

describe("labels", () => {
  it("builds year labels", () => {
    expect(yearOf("abt 1890")).toBe(1890);
    expect(lifeSpanLabel("1921", "1998", false)).toBe("1921 – 1998");
    expect(lifeSpanLabel("12 Mar 1981", null, true)).toBe("b. 1981");
    expect(lifeSpanLabel("abt 1850", "1910", false)).toBe("c. 1850 – 1910");
    expect(lifeSpanLabel(null, null, true)).toBe("");
  });

  it("infers living status", () => {
    const now = new Date("2026-12-16");
    expect(inferLiving(null, false, "1981", now)).toBe(true);
    expect(inferLiving(null, true, "1981", now)).toBe(false);
    expect(inferLiving(null, false, "1890", now)).toBe(false);
    expect(inferLiving(true, true, "1890", now)).toBe(true);
  });
});
