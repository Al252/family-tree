/**
 * Fuzzy genealogy dates.
 *
 * People type dates like "12 Mar 1981", "abt 1890", "before 1900" or
 * "between 1850 and 1855". We keep the text exactly as typed and also store a
 * parsed range (start..end, ISO yyyy-mm-dd) plus a qualifier so dates can be
 * sorted and searched.
 */

export type DateQualifier = "exact" | "about" | "before" | "after" | "between";

export interface ParsedDate {
  qualifier: DateQualifier;
  /** Earliest possible day, ISO yyyy-mm-dd, or null when open-ended. */
  start: string | null;
  /** Latest possible day, ISO yyyy-mm-dd, or null when open-ended. */
  end: string | null;
}

const MONTHS: Record<string, number> = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function pad(n: number, w = 2) {
  return String(n).padStart(w, "0");
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

function iso(y: number, m: number, d: number) {
  return `${pad(y, 4)}-${pad(m)}-${pad(d)}`;
}

/** Parse a single (non-range) date into its earliest and latest day. */
function parseSimple(raw: string): { start: string; end: string } | null {
  const s = raw.trim().toLowerCase().replace(/[,.]/g, " ").replace(/\s+/g, " ");
  if (!s) return null;

  // ISO-ish: 1981-03-12, 1981-03, 1981/03/12
  let m = s.match(/^(\d{3,4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/);
  if (m) {
    const y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12) return null;
    if (m[3]) {
      const d = +m[3];
      if (d < 1 || d > daysInMonth(y, mo)) return null;
      return { start: iso(y, mo, d), end: iso(y, mo, d) };
    }
    return { start: iso(y, mo, 1), end: iso(y, mo, daysInMonth(y, mo)) };
  }

  // Day-first numeric: 12/03/1981
  m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{3,4})$/);
  if (m) {
    const d = +m[1], mo = +m[2], y = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
    return { start: iso(y, mo, d), end: iso(y, mo, d) };
  }

  const parts = s.split(" ");
  // 1981
  if (parts.length === 1 && /^\d{3,4}$/.test(parts[0])) {
    const y = +parts[0];
    return { start: iso(y, 1, 1), end: iso(y, 12, 31) };
  }
  // Mar 1981
  if (parts.length === 2 && MONTHS[parts[0]] && /^\d{3,4}$/.test(parts[1])) {
    const y = +parts[1], mo = MONTHS[parts[0]];
    return { start: iso(y, mo, 1), end: iso(y, mo, daysInMonth(y, mo)) };
  }
  // 12 Mar 1981
  if (parts.length === 3 && /^\d{1,2}$/.test(parts[0]) && MONTHS[parts[1]] && /^\d{3,4}$/.test(parts[2])) {
    const d = +parts[0], mo = MONTHS[parts[1]], y = +parts[2];
    if (d < 1 || d > daysInMonth(y, mo)) return null;
    return { start: iso(y, mo, d), end: iso(y, mo, d) };
  }
  // Mar 12 1981
  if (parts.length === 3 && MONTHS[parts[0]] && /^\d{1,2}$/.test(parts[1]) && /^\d{3,4}$/.test(parts[2])) {
    const mo = MONTHS[parts[0]], d = +parts[1], y = +parts[2];
    if (d < 1 || d > daysInMonth(y, mo)) return null;
    return { start: iso(y, mo, d), end: iso(y, mo, d) };
  }
  return null;
}

function shiftYears(isoDate: string, years: number) {
  const y = +isoDate.slice(0, 4) + years;
  return pad(y, 4) + isoDate.slice(4);
}

/**
 * Parse a fuzzy date. Returns null for empty input or text we cannot read;
 * callers still keep the original text in that case.
 */
export function parseFuzzyDate(input: string | null | undefined): ParsedDate | null {
  if (!input) return null;
  let s = input.trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;

  // GEDCOM-style and English ranges: "bet 1850 and 1855", "between ... and ...", "from ... to ..."
  const range = s.match(/^(?:bet|betw|between|from)\s+(.+?)\s+(?:and|to|-)\s+(.+)$/);
  if (range) {
    const a = parseSimple(range[1]);
    const b = parseSimple(range[2]);
    if (!a || !b) return null;
    return { qualifier: "between", start: a.start, end: b.end };
  }
  const dash = s.match(/^(\d{3,4})\s*-\s*(\d{3,4})$/);
  if (dash) {
    return { qualifier: "between", start: iso(+dash[1], 1, 1), end: iso(+dash[2], 12, 31) };
  }

  const prefixes: [RegExp, DateQualifier][] = [
    [/^(?:abt|about|approx|approximately|around|circa|ca|c|est|cal|~)\.?\s+/, "about"],
    [/^(?:bef|before|by)\.?\s+/, "before"],
    [/^(?:aft|after|since)\.?\s+/, "after"],
  ];
  for (const [re, q] of prefixes) {
    if (re.test(s)) {
      s = s.replace(re, "");
      const p = parseSimple(s);
      if (!p) return null;
      if (q === "about") return { qualifier: "about", start: shiftYears(p.start, -2), end: shiftYears(p.end, 2) };
      if (q === "before") return { qualifier: "before", start: null, end: p.start };
      return { qualifier: "after", start: p.end, end: null };
    }
  }

  const p = parseSimple(s);
  if (!p) return null;
  return { qualifier: "exact", start: p.start, end: p.end };
}

/** Best guess at the year a parsed date refers to, for labels like "1921 – 1998". */
export function yearOf(text: string | null | undefined): number | null {
  const parsed = parseFuzzyDate(text);
  if (parsed) {
    if (parsed.qualifier === "about" && parsed.start) return +parsed.start.slice(0, 4) + 2;
    const anchor = parsed.start ?? parsed.end;
    if (anchor) return +anchor.slice(0, 4);
  }
  const m = text?.match(/\b(\d{4})\b/);
  return m ? +m[1] : null;
}

/** Short year label used on tree cards: "1921 – 1998", "b. 1981", "d. 1890". */
export function lifeSpanLabel(birth: string | null | undefined, death: string | null | undefined, isLiving: boolean) {
  const b = yearOf(birth);
  const d = yearOf(death);
  const approx = (t: string | null | undefined) => (parseFuzzyDate(t)?.qualifier === "exact" ? "" : t ? "c. " : "");
  if (b && d) return `${approx(birth)}${b} – ${approx(death)}${d}`;
  if (b) return isLiving ? `b. ${approx(birth)}${b}` : `${approx(birth)}${b} – ?`;
  if (d) return `d. ${approx(death)}${d}`;
  return "";
}

/** Format an ISO date as "12 Mar 1981" (used for GEDCOM export and display). */
export function formatIsoAsGedcom(isoDate: string) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return `${d} ${MONTH_SHORT[m - 1].toUpperCase()} ${y}`;
}

/**
 * Whether someone should be treated as living: explicit flag wins; otherwise
 * living unless there is a death record or they were born more than 110 years ago.
 */
export function inferLiving(explicit: boolean | null | undefined, hasDeath: boolean, birthText: string | null | undefined, now = new Date()) {
  if (explicit !== null && explicit !== undefined) return explicit;
  if (hasDeath) return false;
  const y = yearOf(birthText);
  if (y && now.getUTCFullYear() - y > 110) return false;
  return true;
}
