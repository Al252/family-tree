/** Quiet two-tone fills for people without a photo. Relatives who share a surname share a tint, so family lines read as groups. */
const TINTS: [string, string][] = [
  ["#7d9c8f", "#486a5d"],
  ["#8497b4", "#4e6587"],
  ["#b7937b", "#86604a"],
  ["#9a8bb4", "#665885"],
  ["#b78d97", "#875966"],
  ["#a99c69", "#746a3f"],
  ["#77a0ab", "#45717e"],
  ["#93a477", "#606f45"],
  ["#ba8f86", "#8b594f"],
  ["#8a90ad", "#585d80"],
  ["#a78aa9", "#745777"],
];

export function tintFor(name: string): [string, string] {
  const surname = name.trim().split(/\s+/).at(-1)?.toLowerCase() ?? "";
  let h = 0x811c9dc5;
  for (const c of surname) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193) >>> 0;
  h ^= h >>> 15;
  return TINTS[(h >>> 0) % TINTS.length];
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (w?: string) => (w ? ([...w][0] ?? "").toUpperCase() : "");
  return words.length > 1 ? first(words[0]) + first(words.at(-1)) : first(words[0]);
}
