import type { FamilyGraph } from "./tree-layout";

export interface Lifetime {
  /** Null when neither they nor any relative has a date to go by. */
  born: number | null;
  died: number | null;
  /** True when the birth year is worked out from relatives. */
  guessed: boolean;
}

const GENERATION = 28;
const LIFESPAN = 80;

/**
 * When each person was here, for moving the tree through time. Missing birth years are worked out from the closest
 * relatives who have one, a generation at a time; these guesses are only ever used to order the picture.
 */
export function lifetimes(
  g: FamilyGraph,
  people: { id: string; isLiving: boolean; birthYear: number | null; deathYear: number | null }[],
  now: number,
): Map<string, Lifetime> {
  const born = new Map<string, number>();
  for (const p of people) if (p.birthYear) born.set(p.id, p.birthYear);
  const queue = [...born.keys()];
  while (queue.length) {
    const id = queue.shift()!;
    const y = born.get(id)!;
    const visit = (rel: string, year: number) => {
      if (born.has(rel) || !g.has(rel)) return;
      born.set(rel, Math.min(now, year));
      queue.push(rel);
    };
    g.partners(id).forEach((r) => visit(r, y));
    g.siblings(id).forEach((r) => visit(r, y + 2));
    g.children(id).forEach((r) => visit(r, y + GENERATION));
    g.parents(id).forEach((r) => visit(r, y - GENERATION));
  }
  return new Map(
    people.map((p) => {
      const b = born.get(p.id) ?? (p.deathYear ? p.deathYear - LIFESPAN : null);
      const died = p.deathYear ?? (p.isLiving ? null : b === null ? null : Math.min(now, b + LIFESPAN));
      return [p.id, { born: b, died, guessed: !p.birthYear }];
    }),
  );
}
