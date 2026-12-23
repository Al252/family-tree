import type { FamilyGraph, TreePerson } from "./tree-layout";

/**
 * "How are we related?": names what `b` is to `a` ("great-aunt", "second cousin once removed",
 * "mother-in-law") and finds the chain of people between them. Pure, so it is easy to test.
 */

type Sex = TreePerson["sex"];
const pick = (sex: Sex, male: string, female: string, either: string) => (sex === "male" ? male : sex === "female" ? female : either);

/** Steps up from a person to each of their ancestors. Unknown shared parents count too, so siblings without parents still match. */
function ancestorSteps(g: FamilyGraph, id: string) {
  const steps = new Map<string, number>([[id, 0]]);
  const queue = [id];
  while (queue.length) {
    const cur = queue.shift()!;
    const n = steps.get(cur)! + 1;
    for (const f of g.parentFamilies(cur)) {
      const known = [f.partner1Id, f.partner2Id].filter((p): p is string => !!p);
      for (const up of known.length ? known : [`unknown:${f.id}`]) {
        if (steps.has(up)) continue;
        steps.set(up, n);
        queue.push(up);
      }
    }
  }
  return steps;
}

const ORDINALS = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth"];
const greats = (n: number) => "great-".repeat(Math.max(0, n));

/** The blood relationship, given how many generations each is below their closest shared ancestor. */
function bloodWord(up: number, down: number, sex: Sex): string {
  if (down === 0) return up === 1 ? pick(sex, "father", "mother", "parent") : `${greats(up - 2)}grand${pick(sex, "father", "mother", "parent")}`;
  if (up === 0) return down === 1 ? pick(sex, "son", "daughter", "child") : `${greats(down - 2)}grand${pick(sex, "son", "daughter", "child")}`;
  if (up === 1 && down === 1) return pick(sex, "brother", "sister", "sibling");
  if (down === 1) return greats(up - 2) + pick(sex, "uncle", "aunt", "aunt or uncle");
  if (up === 1) return greats(down - 2) + pick(sex, "nephew", "niece", "niece or nephew");
  const degree = Math.min(up, down) - 1;
  const removed = Math.abs(up - down);
  const times = removed === 0 ? "" : removed === 1 ? " once removed" : removed === 2 ? " twice removed" : ` ${removed} times removed`;
  return `${ORDINALS[degree] ?? `${degree}th`} cousin${times}`;
}

function blood(g: FamilyGraph, a: string, b: string): { up: number; down: number } | null {
  const A = ancestorSteps(g, a);
  const B = ancestorSteps(g, b);
  let best: { up: number; down: number } | null = null;
  for (const [id, up] of A) {
    const down = B.get(id);
    if (down !== undefined && (!best || up + down < best.up + best.down)) best = { up, down };
  }
  return best;
}

/** What `b` is to `a`, in lower case, or null if they are only distantly joined by marriage (or not at all). */
export function kinship(g: FamilyGraph, a: string, b: string): string | null {
  if (a === b || !g.has(a) || !g.has(b)) return null;
  const sex = g.people.get(b)!.sex;
  if (g.partners(a).includes(b)) return "partner";
  const direct = blood(g, a, b);
  if (direct) return bloodWord(direct.up, direct.down, sex);

  // b is a blood relative of a's partner.
  for (const p of g.partners(a)) {
    const r = blood(g, p, b);
    if (!r) continue;
    if (r.up === 0 && r.down === 1) return pick(sex, "stepson", "stepdaughter", "stepchild");
    if ((r.up === 1 && r.down === 0) || (r.up === 1 && r.down === 1)) return `${bloodWord(r.up, r.down, sex)}-in-law`;
    return `partner’s ${bloodWord(r.up, r.down, sex)}`;
  }
  // b is the partner of a blood relative of a.
  for (const q of g.partners(b)) {
    const r = blood(g, a, q);
    if (!r) continue;
    if (r.up === 1 && r.down === 0) return pick(sex, "stepfather", "stepmother", "step-parent");
    if ((r.up === 0 && r.down === 1) || (r.up === 1 && r.down === 1)) return `${bloodWord(r.up, r.down, sex)}-in-law`;
    if (r.down === 1) return `${bloodWord(r.up, r.down, sex)} by marriage`;
    return `${bloodWord(r.up, r.down, g.people.get(q)!.sex)}’s partner`;
  }
  return null;
}

/** The shortest chain of people from `a` to `b`, through parents, children and partners. */
export function kinPath(g: FamilyGraph, a: string, b: string): string[] | null {
  if (!g.has(a) || !g.has(b)) return null;
  const from = new Map<string, string | null>([[a, null]]);
  const queue = [a];
  while (queue.length) {
    const cur = queue.shift()!;
    if (cur === b) {
      const path: string[] = [];
      for (let x: string | null = b; x; x = from.get(x) ?? null) path.unshift(x);
      return path;
    }
    // Siblings are a step of their own only when nobody knows who their parents are.
    const orphans = g.parentFamilies(cur).flatMap((f) => (f.partner1Id || f.partner2Id ? [] : f.childIds));
    for (const n of [...g.parents(cur), ...g.children(cur), ...orphans, ...g.partners(cur)]) {
      if (from.has(n) || !g.has(n)) continue;
      from.set(n, cur);
      queue.push(n);
    }
  }
  return null;
}
