import "server-only";
import { and, asc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { notify } from "@/server/notices";
import { deleteStored } from "@/server/storage";

/**
 * Deleting an account, and what it means for the families it belongs to:
 * - a family with no other member is deleted with it, photos included;
 * - a family where they are the only owner needs a new owner first;
 * - in any other, their second takes over as branch head, and their person stays on the tree.
 */

const { branches, filesToDelete, media, notifications, people, successions, treeMembers, trees, users } = schema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Notice = Parameters<typeof notify>;

export interface DeletionPlan {
  /** Families deleted along with the account. */
  deletes: { id: string; name: string }[];
  /** Families that need another owner first. */
  blocked: { id: string; name: string }[];
  leaves: { id: string; name: string }[];
}

export async function deletionPlan(userId: string, tx: Tx | typeof db = db): Promise<DeletionPlan> {
  const mine = await tx
    .select({ id: trees.id, name: trees.name, role: treeMembers.role })
    .from(treeMembers)
    .innerJoin(trees, eq(trees.id, treeMembers.treeId))
    .where(and(eq(treeMembers.userId, userId), eq(treeMembers.status, "active")))
    .orderBy(asc(trees.name));
  const plan: DeletionPlan = { deletes: [], blocked: [], leaves: [] };
  for (const { role, ...t } of mine) {
    const others = await tx
      .select({ role: treeMembers.role })
      .from(treeMembers)
      .where(and(eq(treeMembers.treeId, t.id), eq(treeMembers.status, "active"), ne(treeMembers.userId, userId)));
    if (!others.length) plan.deletes.push(t);
    else if (role === "owner" && !others.some((o) => o.role === "owner")) plan.blocked.push(t);
    else plan.leaves.push(t);
  }
  return plan;
}

/** Someone leaves a family: hand on any branch they lead, and stop any change of head in their favour. */
export async function releaseLeadership(tx: Tx, treeId: string, userId: string, name: string): Promise<Notice[]> {
  const notices: Notice[] = [];
  const led = await tx
    .select()
    .from(branches)
    .where(and(eq(branches.treeId, treeId), or(eq(branches.headUserId, userId), eq(branches.secondUserId, userId))));
  for (const b of led) {
    const wasHead = b.headUserId === userId;
    await tx
      .update(branches)
      .set({ headUserId: wasHead ? b.secondUserId : b.headUserId, secondUserId: null, updatedAt: new Date() })
      .where(eq(branches.id, b.id));
    if (wasHead && b.secondUserId) notices.push([treeId, [b.secondUserId], `${name} left the family, so you are now head of a branch.`, `/family/${b.id}`]);
    else if (wasHead) {
      const owners = await tx
        .select({ id: treeMembers.userId })
        .from(treeMembers)
        .where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.role, "owner"), eq(treeMembers.status, "active"), ne(treeMembers.userId, userId)));
      notices.push([treeId, owners.map((o) => o.id), `${name} left the family, so a branch they led has no head.`, `/family/${b.id}`]);
    }
  }
  const inTree = tx.select({ id: branches.id }).from(branches).where(eq(branches.treeId, treeId));
  await tx
    .update(successions)
    .set({ status: "cancelled", resolvedAt: new Date(), outcome: `${name} left the family.` })
    .where(and(eq(successions.status, "awaiting_heads"), eq(successions.candidateUserId, userId), inArray(successions.branchId, inTree)));
  // They can't be put back as head by revoking an earlier change.
  await tx.update(successions).set({ previousHeadUserId: null }).where(and(eq(successions.previousHeadUserId, userId), inArray(successions.branchId, inTree)));
  await tx.update(successions).set({ previousSecondUserId: null }).where(and(eq(successions.previousSecondUserId, userId), inArray(successions.branchId, inTree)));
  // Nothing more about this family goes to them by email.
  await tx.update(notifications).set({ emailPending: false }).where(and(eq(notifications.userId, userId), eq(notifications.treeId, treeId)));
  return notices;
}

/** Delete the account. `agreed` lists the families the person was told would be deleted; anything else stops it. */
export async function deleteAccount(userId: string, name: string, agreed: string[]): Promise<{ error?: string }> {
  const result = await db.transaction(async (tx) => {
    // Hold the families still, so two people leaving at once can't both rely on the other staying.
    const mine = tx.select({ id: treeMembers.treeId }).from(treeMembers).where(eq(treeMembers.userId, userId));
    await tx.select({ id: trees.id }).from(trees).where(inArray(trees.id, mine)).orderBy(asc(trees.id)).for("update");
    const plan = await deletionPlan(userId, tx);
    if (plan.blocked.length) return { error: `Make someone else an owner of ${plan.blocked.map((t) => t.name).join(" and ")} first.` };
    if (plan.deletes.some((t) => !agreed.includes(t.id))) return { error: "Your families have changed since you opened this page. Reload it and check again." };

    const notices: Notice[] = [];
    for (const t of plan.leaves) notices.push(...(await releaseLeadership(tx, t.id, userId, name)));
    const ids = plan.deletes.map((t) => t.id);
    if (ids.length) {
      const files = await tx.select({ a: media.storageKey, b: media.thumbKey }).from(media).where(inArray(media.treeId, ids));
      const keys = files.flatMap((f) => [f.a, f.b]).filter((k): k is string => !!k);
      for (let i = 0; i < keys.length; i += 1000) {
        await tx.insert(filesToDelete).values(keys.slice(i, i + 1000).map((storageKey) => ({ storageKey }))).onConflictDoNothing();
      }
      await tx.delete(trees).where(inArray(trees.id, ids));
    }
    await tx.delete(users).where(eq(users.id, userId));
    return { notices };
  });
  if ("error" in result) return result;
  for (const n of result.notices!) await notify(...n);
  return {};
}

/** Delete a family only if it holds nothing and nobody else. Returns false, changing nothing, otherwise. */
export async function removeEmptyFamily(userId: string, treeId: string): Promise<boolean> {
  return db.transaction(async (tx) => {
    // The lock stops anyone being added between the check and the delete.
    const [tree] = await tx.select({ id: trees.id }).from(trees).where(eq(trees.id, treeId)).for("update");
    if (!tree) return false;
    const members = await tx.select().from(treeMembers).where(eq(treeMembers.treeId, treeId));
    const [me] = members;
    if (members.length !== 1 || me.userId !== userId || me.role !== "owner" || me.status !== "active") return false;
    const [person] = await tx.select({ id: people.id }).from(people).where(eq(people.treeId, treeId)).limit(1);
    const [photo] = await tx.select({ id: media.id }).from(media).where(eq(media.treeId, treeId)).limit(1);
    if (person || photo) return false;
    await tx.delete(trees).where(eq(trees.id, treeId));
    return true;
  });
}

/** Delete stored files whose family is gone. Each stays listed until storage confirms, so failures are retried daily. */
export async function deleteQueuedFiles(limit = 5000) {
  for (let done = 0; done < limit; ) {
    const rows = await db.select({ key: filesToDelete.storageKey }).from(filesToDelete).orderBy(sql`${filesToDelete.createdAt}`).limit(200);
    if (!rows.length) return;
    const keys = rows.map((r) => r.key);
    await deleteStored(...keys);
    await db.delete(filesToDelete).where(inArray(filesToDelete.storageKey, keys));
    done += keys.length;
  }
}
