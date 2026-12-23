import { kinship } from "./kinship";
import type { FamilyGraph } from "./tree-layout";

export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

export interface Found {
  id: string;
  /** What they are to the person searching, when known. */
  relation: string | null;
}

/**
 * People matching what was typed, by name ("rose k") or by what they are to `meId` ("grandmother", "my cousin").
 * Names that start with the text come first.
 */
export function findPeople(g: FamilyGraph, text: string, meId: string | null, limit = 8): Found[] {
  const term = fold(text.trim()).replace(/^my /, "");
  if (!term) return [];
  const words = term.split(/\s+/);
  const out: { id: string; rank: number; name: string; relation: string | null }[] = [];
  for (const p of g.people.values()) {
    const name = fold(p.name);
    const parts = name.split(/\s+/);
    const relation = meId ? kinship(g, meId, p.id) : null;
    let rank = -1;
    if (name.startsWith(term)) rank = 0;
    else if (words.every((w) => parts.some((n) => n.startsWith(w)))) rank = 1;
    else if (relation && term.length > 2 && fold(relation) === term) rank = 2;
    else if (relation && term.length > 2 && fold(relation).split(/[\s-]/).some((r) => r.startsWith(term))) rank = 3;
    else if (relation && term.length > 2 && fold(relation).includes(term)) rank = 4;
    else if (name.includes(term)) rank = 5;
    if (rank >= 0) out.push({ id: p.id, rank, name: p.name, relation });
  }
  return out
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ id, relation }) => ({ id, relation }));
}
