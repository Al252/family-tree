import "server-only";
import { and, desc, eq, gt, inArray, lt, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Succession } from "@/db/schema";
import { successionMode, tallyVotes } from "@/lib/branches";
import type { SessionUser } from "@/server/auth";
import { eligibleMembers, leadersOf, loadBranchesFresh, notify, type BranchWithMembers } from "@/server/governance";

/**
 * Changing a family head when the head and second can't be reached.
 *
 * The pool is everyone eligible in the branch (an editor or owner linked to a person in it) other than
 * the current head and second.
 * - One person in the pool: they can claim the role.
 * - Several: any of them can call a vote. Everyone in the pool votes for anyone in the pool, for 7 days
 *   or until all have voted. Most votes wins; a tie goes to whoever reached the count first.
 * Either way the result then waits on the current head and second, who are notified and can accept or
 * reject it. If neither answers within 7 days, it takes effect, and they then have 3 more days to revoke it
 * and take back control. If the branch has no head or second, it takes effect at once.
 */

export const WINDOW_DAYS = 7;
/** After a change takes effect because nobody answered, the previous head and second can still take it back. */
export const REVOKE_DAYS = 3;
const { branches, successions, successionVotes, users } = schema;
const later = (days: number) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);

export async function successionPool(treeId: string, branch: BranchWithMembers) {
  const leaders = leadersOf(branch);
  return (await eligibleMembers(treeId, branch)).filter((u) => !leaders.includes(u.id));
}

export async function openSuccession(branchId: string) {
  const [s] = await db
    .select()
    .from(successions)
    .where(and(eq(successions.branchId, branchId), inArray(successions.status, ["voting", "awaiting_heads"])));
  return s ?? null;
}

async function branchName(treeId: string, b: BranchWithMembers) {
  const { graph } = await loadBranchesFresh(treeId);
  return graph.people.get(b.rootPersonId)?.name ?? "this";
}

async function getBranch(treeId: string, branchId: string) {
  const { list } = await loadBranchesFresh(treeId);
  const b = list.find((x) => x.id === branchId);
  if (!b) throw new Error("That branch no longer exists.");
  return b;
}

/** Hand the result to the current head and second, or apply it at once if there are none. */
async function awaitHeads(treeId: string, b: BranchWithMembers, s: Pick<Succession, "id">, candidateId: string) {
  const leaders = leadersOf(b);
  if (!leaders.length) {
    await complete(treeId, b, s.id, candidateId, null, "There was no head or second to ask, so it took effect at once.");
    return;
  }
  await db
    .update(successions)
    .set({ status: "awaiting_heads", candidateUserId: candidateId, objectionEndsAt: later(WINDOW_DAYS) })
    .where(eq(successions.id, s.id));
  const [cand] = await db.select({ name: users.name }).from(users).where(eq(users.id, candidateId));
  await notify(
    leaders,
    `${cand?.name ?? "Someone"} is set to become head of the ${await branchName(treeId, b)} branch. Accept or reject within ${WINDOW_DAYS} days, or it takes effect.`,
    `/family/${b.id}`,
  );
}

async function complete(
  treeId: string,
  b: BranchWithMembers,
  successionId: string,
  newHead: string,
  by: string | null,
  outcome: string,
  opts: { revocable?: boolean } = {},
) {
  const revocable = !!opts.revocable && leadersOf(b).length > 0;
  const done = await db
    .update(successions)
    .set({
      status: "completed",
      candidateUserId: newHead,
      resolvedBy: by,
      resolvedAt: new Date(),
      outcome,
      ...(revocable
        ? { previousHeadUserId: b.headUserId, previousSecondUserId: b.secondUserId, revocableUntil: later(REVOKE_DAYS) }
        : {}),
    })
    .where(and(eq(successions.id, successionId), inArray(successions.status, ["voting", "awaiting_heads"])))
    .returning({ id: successions.id });
  if (!done.length) return;
  await db
    .update(branches)
    .set({ headUserId: newHead, secondUserId: b.secondUserId === newHead ? null : b.secondUserId, updatedAt: new Date() })
    .where(eq(branches.id, b.id));
  const [cand] = await db.select({ name: users.name }).from(users).where(eq(users.id, newHead));
  const everyone = [...(await eligibleMembers(treeId, b)).map((u) => u.id), ...leadersOf(b)];
  await notify(everyone, `${cand?.name ?? "Someone"} is now head of the ${await branchName(treeId, b)} branch.`, `/family/${b.id}`);
  if (revocable) {
    await notify(
      leadersOf(b),
      `Nobody answered in ${WINDOW_DAYS} days, so ${cand?.name ?? "someone"} took over the ${await branchName(treeId, b)} branch. You have ${REVOKE_DAYS} days to revoke it and take back control.`,
      `/family/${b.id}`,
    );
  }
}

/** The change of head that the previous head or second can still revoke, if any. */
export async function revocableSuccession(branchId: string) {
  const [s] = await db
    .select()
    .from(successions)
    .where(and(eq(successions.branchId, branchId), eq(successions.status, "completed"), gt(successions.revocableUntil, new Date())))
    .orderBy(desc(successions.resolvedAt))
    .limit(1);
  return s ?? null;
}

/** The previous head or second (or an owner) takes back control within the revoke window. */
export async function revokeSuccession(user: SessionUser, treeId: string, successionId: string) {
  const [s] = await db.select().from(successions).where(eq(successions.id, successionId));
  if (!s || s.status !== "completed" || !s.revocableUntil || s.revocableUntil.getTime() <= Date.now()) {
    throw new Error(`This can no longer be revoked: the ${REVOKE_DAYS}-day window has passed.`);
  }
  await getBranch(treeId, s.branchId); // must be this family's
  if (![s.previousHeadUserId, s.previousSecondUserId].includes(user.id) && user.role !== "owner") {
    throw new Error("Only the previous head or second can revoke this.");
  }
  const b = await getBranch(treeId, s.branchId);
  const done = await db
    .update(successions)
    .set({ status: "revoked", revocableUntil: null, outcome: `${s.outcome ?? ""} Revoked by ${user.name}.`.trim() })
    .where(and(eq(successions.id, s.id), eq(successions.status, "completed")))
    .returning({ id: successions.id });
  if (!done.length) return;
  await db
    .update(branches)
    .set({ headUserId: s.previousHeadUserId, secondUserId: s.previousSecondUserId, updatedAt: new Date() })
    .where(eq(branches.id, b.id));
  const everyone = [...(await eligibleMembers(treeId, b)).map((u) => u.id), ...leadersOf(b), s.previousHeadUserId, s.previousSecondUserId];
  await notify(everyone, `${user.name} revoked the change of head for the ${await branchName(treeId, b)} branch, so the previous leaders are back.`, `/family/${b.id}`);
}

export async function claimHeadship(user: SessionUser, treeId: string, branchId: string) {
  const b = await getBranch(treeId, branchId);
  if (await openSuccession(b.id)) throw new Error("A change of head is already under way for this branch.");
  const pool = await successionPool(treeId, b);
  if (!pool.some((u) => u.id === user.id)) throw new Error("Only someone linked to a person in this branch (and not already its head or second) can do this.");
  if (successionMode(pool.length) !== "claim") throw new Error("Several people could lead this branch, so start a vote instead.");
  const [s] = await db.insert(successions).values({ branchId: b.id, kind: "claim", status: "awaiting_heads", startedBy: user.id, candidateUserId: user.id }).returning();
  await awaitHeads(treeId, b, s, user.id);
}

export async function startElection(user: SessionUser, treeId: string, branchId: string) {
  const b = await getBranch(treeId, branchId);
  if (await openSuccession(b.id)) throw new Error("A change of head is already under way for this branch.");
  const pool = await successionPool(treeId, b);
  if (!pool.some((u) => u.id === user.id)) throw new Error("Only someone linked to a person in this branch (and not already its head or second) can do this.");
  if (successionMode(pool.length) !== "election") throw new Error("You’re the only one who could lead this branch, so put yourself forward instead.");
  await db.insert(successions).values({ branchId: b.id, kind: "election", status: "voting", startedBy: user.id, votingEndsAt: later(WINDOW_DAYS) });
  await notify(
    pool.map((u) => u.id),
    `${user.name} started a vote for a new head of the ${await branchName(treeId, b)} branch. Voting is open for ${WINDOW_DAYS} days.`,
    `/family/${b.id}`,
  );
  await notify(leadersOf(b), `${user.name} started a vote for a new head of the ${await branchName(treeId, b)} branch. You’ll be asked to accept or reject the result.`, `/family/${b.id}`);
}

export async function castVote(user: SessionUser, treeId: string, successionId: string, candidateId: string) {
  const [s] = await db.select().from(successions).where(eq(successions.id, successionId));
  if (!s || s.status !== "voting") throw new Error("This vote has closed.");
  const b = await getBranch(treeId, s.branchId);
  const pool = await successionPool(treeId, b);
  if (!pool.some((u) => u.id === user.id)) throw new Error("You can’t vote in this branch.");
  if (!pool.some((u) => u.id === candidateId)) throw new Error("That person can’t be chosen.");
  await db
    .insert(successionVotes)
    .values({ successionId, voterUserId: user.id, candidateUserId: candidateId })
    .onConflictDoUpdate({ target: [successionVotes.successionId, successionVotes.voterUserId], set: { candidateUserId: candidateId, createdAt: new Date() } });
  await settleSuccession(treeId, s.id);
}

/** The current head or second (or a tree owner) answers a pending change of head. */
export async function respondToSuccession(user: SessionUser, treeId: string, successionId: string, accept: boolean) {
  const [s] = await db.select().from(successions).where(eq(successions.id, successionId));
  if (!s || s.status !== "awaiting_heads" || !s.candidateUserId) throw new Error("There is nothing to answer here any more.");
  const b = await getBranch(treeId, s.branchId);
  if (!leadersOf(b).includes(user.id) && user.role !== "owner") throw new Error("Only the current head or second can answer this.");
  if (accept) {
    await complete(treeId, b, s.id, s.candidateUserId, user.id, `Accepted by ${user.name}.`);
    return;
  }
  const done = await db
    .update(successions)
    .set({ status: "rejected", resolvedBy: user.id, resolvedAt: new Date(), outcome: `Rejected by ${user.name}.` })
    .where(and(eq(successions.id, s.id), eq(successions.status, "awaiting_heads")))
    .returning({ id: successions.id });
  if (!done.length) return;
  const voters = await db.select({ id: successionVotes.voterUserId }).from(successionVotes).where(eq(successionVotes.successionId, s.id));
  await notify(
    [s.candidateUserId, s.startedBy, ...voters.map((v) => v.id)],
    `${user.name} rejected the change of head for the ${await branchName(treeId, b)} branch.`,
    `/family/${b.id}`,
  );
}

export async function cancelSuccession(user: SessionUser, treeId: string, successionId: string) {
  const [s] = await db.select().from(successions).where(eq(successions.id, successionId));
  if (!s || !["voting", "awaiting_heads"].includes(s.status)) return;
  await getBranch(treeId, s.branchId); // must be this family's
  if (s.startedBy !== user.id && user.role !== "owner") throw new Error("Only whoever started this can cancel it.");
  await db
    .update(successions)
    .set({ status: "cancelled", resolvedBy: user.id, resolvedAt: new Date(), outcome: `Cancelled by ${user.name}.` })
    .where(eq(successions.id, s.id));
}

/** Move one succession on if its time is up (or everyone has voted). */
async function settleSuccession(treeId: string, successionId: string) {
  const [s] = await db.select().from(successions).where(eq(successions.id, successionId));
  if (!s) return;
  const b = await getBranch(treeId, s.branchId).catch(() => null);
  if (!b) return;
  const now = Date.now();
  if (s.status === "voting") {
    const votes = await db.select().from(successionVotes).where(eq(successionVotes.successionId, s.id));
    const pool = await successionPool(treeId, b);
    const allVoted = pool.length > 0 && pool.every((u) => votes.some((v) => v.voterUserId === u.id));
    if (!allVoted && s.votingEndsAt && s.votingEndsAt.getTime() > now) return;
    const eligible = new Set(pool.map((u) => u.id));
    const { winner } = tallyVotes(votes.filter((v) => eligible.has(v.candidateUserId) && eligible.has(v.voterUserId)));
    if (!winner) {
      await db
        .update(successions)
        .set({ status: "cancelled", resolvedAt: new Date(), outcome: "Nobody voted." })
        .where(eq(successions.id, s.id));
      return;
    }
    await awaitHeads(treeId, b, s, winner);
  } else if (s.status === "awaiting_heads" && s.objectionEndsAt && s.objectionEndsAt.getTime() <= now && s.candidateUserId) {
    await complete(treeId, b, s.id, s.candidateUserId, null, `Nobody answered within ${WINDOW_DAYS} days, so it took effect.`, { revocable: true });
  }
}

/**
 * There is no background scheduler, so deadlines are checked whenever someone uses the app.
 * Cheap: one query when nothing is due.
 */
export async function settleDueSuccessions(treeId: string) {
  const now = new Date();
  const due = await db
    .select({ id: successions.id })
    .from(successions)
    .where(
      or(
        and(eq(successions.status, "voting"), lt(successions.votingEndsAt, now)),
        and(eq(successions.status, "awaiting_heads"), lt(successions.objectionEndsAt, now)),
      ),
    );
  for (const s of due) await settleSuccession(treeId, s.id);
}

export async function votesFor(successionId: string) {
  return db
    .select({ voterUserId: successionVotes.voterUserId, candidateUserId: successionVotes.candidateUserId, count: sql<number>`1` })
    .from(successionVotes)
    .where(eq(successionVotes.successionId, successionId));
}
