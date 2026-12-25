/** Longest message anyone can post. */
export const MAX_MESSAGE = 4000;

export const MAX_REASON = 500;

/** Tidy what someone typed: no stray space at the ends, and never more than one empty line in a row. */
export function tidyMessage(raw: string) {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type Piece = { text: string; href?: string };

/** Split a message into plain text and the web addresses in it. Only http(s), so nothing else can become a link. */
export function linkPieces(body: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of body.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    // Punctuation after an address belongs to the sentence, and so does a bracket the address didn't open.
    let url = m[0].replace(/[.,;:!?'’”]+$/, "");
    if (url.endsWith(")") && !url.includes("(")) url = url.slice(0, -1).replace(/[.,;:!?]+$/, "");
    if (!URL.canParse(url)) continue;
    if (m.index > at) out.push({ text: body.slice(at, m.index) });
    out.push({ text: url, href: url });
    at = m.index + url.length;
  }
  if (at < body.length) out.push({ text: body.slice(at) });
  return out;
}

const MINUTE = 60_000;
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/** "Just now", "5 min ago", "14:20", "Yesterday, 14:20", "3 Mar, 14:20", in the reader's own time zone. */
export function whenLabel(at: Date, now: Date) {
  const ms = +now - +at;
  if (ms < MINUTE) return "Just now";
  if (ms < 60 * MINUTE) return `${Math.floor(ms / MINUTE)} min ago`;
  const time = at.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  if (sameDay(at, now)) return time;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(at, yesterday)) return `Yesterday, ${time}`;
  const year = at.getFullYear() === now.getFullYear() ? undefined : ("numeric" as const);
  return `${at.toLocaleDateString("en-GB", { day: "numeric", month: "short", year })}, ${time}`;
}

/** Who a new post is for, as the form sends it: "family", "heads", or a branch's id. */
export type Target = string;

/** "Ruth", "Ruth and Sam", "Ruth, Sam and 3 others". */
export function namesInShort(names: string[]) {
  if (!names.length) return "";
  if (names.length <= 2) return names.join(" and ");
  if (names.length === 3) return `${names[0]}, ${names[1]} and ${names[2]}`;
  return `${names[0]}, ${names[1]} and ${names.length - 2} others`;
}
