import type { FamilyGraph } from "./tree-layout";

/**
 * People in the branch rooted at `rootId`: the root, the root's partners, every descendant,
 * and each descendant's partners (people who married in belong to the branch they married into).
 */
export function branchMembers(g: FamilyGraph, rootId: string): Set<string> {
  const out = new Set<string>();
  if (!g.has(rootId)) return out;
  const queue = [rootId];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift()!;
    if (seen.has(id)) continue;
    seen.add(id);
    out.add(id);
    for (const p of g.partners(id)) out.add(p);
    for (const c of g.children(id)) queue.push(c);
  }
  return out;
}

export interface BranchShape {
  id: string;
  members: Set<string>;
}

/** Branches that contain the person, innermost (smallest) first. Nested branches are subsets of their parents. */
export function branchesContaining<B extends BranchShape>(branches: B[], personId: string): B[] {
  return branches.filter((b) => b.members.has(personId)).sort((a, b) => a.members.size - b.members.size);
}

/**
 * How a member can become head:
 * - "claim": they are the only eligible member besides the current head and second, so they can put themselves forward;
 * - "election": several are eligible, so the family votes;
 * - null: nobody else is eligible.
 */
export function successionMode(poolSize: number): "claim" | "election" | null {
  if (poolSize <= 0) return null;
  return poolSize === 1 ? "claim" : "election";
}

/**
 * The election winner: most votes. A tie goes to whoever reached the winning count first,
 * so the result never depends on database order. No votes, no winner.
 */
export function tallyVotes(votes: { candidateUserId: string; createdAt: Date }[]): { winner: string | null; counts: Map<string, number> } {
  const counts = new Map<string, number>();
  const reachedAt = new Map<string, number>();
  const sorted = [...votes].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  for (const v of sorted) {
    const n = (counts.get(v.candidateUserId) ?? 0) + 1;
    counts.set(v.candidateUserId, n);
    reachedAt.set(`${v.candidateUserId}:${n}`, v.createdAt.getTime());
  }
  let winner: string | null = null;
  let best = 0;
  for (const [c, n] of counts) {
    if (n > best || (n === best && winner && reachedAt.get(`${c}:${n}`)! < reachedAt.get(`${winner}:${n}`)!)) {
      winner = c;
      best = n;
    }
  }
  return { winner, counts };
}

/**
 * Someone put themselves forward as head, and the branch's members were asked to approve.
 * - A majority of everyone asked rejecting ends it at once; a majority approving settles it at once when there
 *   is no head or second (they keep their own right to reject until the deadline).
 * - When the time is up, the answers given decide: approved unless more rejected than approved, so silence or a tie lets it stand.
 */
export function claimOutcome(c: { asked: number; approvals: number; rejections: number; timeUp: boolean; hasLeaders: boolean }): "approved" | "rejected" | "pending" {
  const majority = Math.floor(c.asked / 2) + 1;
  if (c.asked > 0 && c.rejections >= majority) return "rejected";
  if (c.asked > 0 && c.approvals >= majority && !c.hasLeaders) return "approved";
  if (!c.timeUp) return "pending";
  return c.rejections > c.approvals ? "rejected" : "approved";
}
