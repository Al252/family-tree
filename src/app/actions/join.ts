"use server";

import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import type { UserRole } from "@/db/schema";
import { CONFIRM_FIRST, mustConfirmEmail, requireAccount, requireUser } from "@/server/auth";
import { allow } from "@/server/limits";
import { joinApprovers, loadBranchesFresh } from "@/server/governance";
import { notify } from "@/server/notices";
import { removeEmptyFamily } from "@/server/account-deletion";
import { membership } from "@/server/members";
import { checkFamilyPassword, familyPasswordSet } from "@/lib/session";

const { trees, treeMembers, users, people } = schema;

export interface JoinState {
  error?: string;
  ok?: string;
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** Split "Mary Ann Hart" into given names and surname. */
function splitName(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length < 2) return { givenName: parts[0] ?? "", surname: "" };
  return { givenName: parts.slice(0, -1).join(" "), surname: parts.at(-1)! };
}

/** Ask to join a family. Goes to its heads (and the chosen branch's head and second) for approval. */
export async function requestToJoin(treeId: string, _prev: JoinState, fd: FormData): Promise<JoinState> {
  const me = await requireAccount();
  if (mustConfirmEmail(me)) return { error: CONFIRM_FIRST };
  const [tree] = await db.select().from(trees).where(eq(trees.id, treeId));
  if (!tree) return { error: "That family no longer exists." };
  const existing = await membership(treeId, me.id);
  if (existing?.status === "active") return { error: "You’re already in this family." };
  if (existing?.status === "pending") return { error: "You’ve already asked to join. The family’s heads have been told." };
  const message = str(fd, "message").slice(0, 500);
  if (!message) return { error: "Tell the family’s heads how you’re related, so they can recognise you." };
  if (!(await allow("joinUser", me.id))) return { error: "You’ve asked to join several families today. Try again tomorrow." };
  let branchId: string | null = str(fd, "branchId") || null;
  if (branchId) {
    const { list } = await loadBranchesFresh(treeId);
    if (!list.some((b) => b.id === branchId)) branchId = null;
  }
  await db.insert(treeMembers).values({ treeId, userId: me.id, role: "editor", status: "pending", message, requestedBranchId: branchId });
  const approvers = await joinApprovers(treeId, branchId);
  await notify(treeId, approvers, `${me.name} asked to join ${tree.name}. Read their message and decide in your inbox.`, "/inbox");
  revalidatePath("/join");
  return { ok: "Request sent. You’ll be able to see the tree once a family head approves it." };
}

export async function cancelJoinRequest(treeId: string) {
  const me = await requireAccount();
  await db.delete(treeMembers).where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.userId, me.id), eq(treeMembers.status, "pending")));
  revalidatePath("/join");
}

/** Start a new, separate family with yourself as its owner and first person. */
export async function startFamily(_prev: JoinState, fd: FormData): Promise<JoinState> {
  const me = await requireAccount();
  const surname = str(fd, "surname").slice(0, 60);
  const origin = str(fd, "origin").slice(0, 120) || null;
  if (!surname) return { error: "Enter the family surname." };
  if (mustConfirmEmail(me)) return { error: CONFIRM_FIRST };
  if (!(await allow("startUser", me.id))) return { error: "You’ve started several families today. Try again tomorrow." };
  const { givenName } = splitName(me.name);
  const treeId = await db.transaction(async (tx) => {
    const [tree] = await tx.insert(trees).values({ name: `${surname} family`, surname, origin }).returning();
    const [person] = await tx.insert(people).values({ treeId: tree.id, givenName, surname, isLiving: true }).returning({ id: people.id });
    await tx.insert(treeMembers).values({ treeId: tree.id, userId: me.id, role: "owner", status: "active", personId: person.id });
    await tx.update(users).set({ currentTreeId: tree.id }).where(eq(users.id, me.id));
    return tree.id;
  });
  revalidatePath("/", "layout");
  redirect(`/tree?focus=${(await membership(treeId, me.id))!.personId}`);
}

export async function switchFamily(treeId: string) {
  const me = await requireAccount();
  const m = await membership(treeId, me.id);
  if (!m || m.status !== "active") return;
  await db.update(users).set({ currentTreeId: treeId }).where(eq(users.id, me.id));
  revalidatePath("/", "layout");
  redirect("/tree");
}

/** Delete a family you own that has nothing in it: no people, no photos and no other members. */
export async function deleteEmptyFamily(treeId: string) {
  const me = await requireAccount();
  if (!(await removeEmptyFamily(me.id, treeId))) throw new Error("This family isn’t empty any more, so it was kept.");
  revalidatePath("/", "layout");
}

/** A family head (or the chosen branch's head or second) decides a join request. */
export async function decideJoin(userId: string, approve: boolean, fd?: FormData): Promise<JoinState> {
  const me = await requireUser();
  const m = await membership(me.treeId, userId);
  if (!m || m.status !== "pending") return { error: "This request was already decided." };
  const approvers = await joinApprovers(me.treeId, m.requestedBranchId);
  if (!approvers.includes(me.id) && me.role !== "owner") return { error: "Only the family’s heads can decide this." };
  const [tree] = await db.select({ name: trees.name }).from(trees).where(eq(trees.id, me.treeId));
  if (!approve) {
    await db.delete(treeMembers).where(and(eq(treeMembers.treeId, me.treeId), eq(treeMembers.userId, userId), eq(treeMembers.status, "pending")));
    await notify(null, [userId], `${me.name} declined your request to join ${tree?.name ?? "the family"}.`, "/join");
    revalidatePath("/", "layout");
    return {};
  }
  const role = (fd?.get("role") === "viewer" ? "viewer" : "editor") as UserRole;
  let personId: string | null = (fd?.get("personId") as string) || null;
  if (personId) {
    const [p] = await db.select({ id: people.id }).from(people).where(and(eq(people.id, personId), eq(people.treeId, me.treeId)));
    const [taken] = await db.select({ u: treeMembers.userId }).from(treeMembers).where(eq(treeMembers.personId, personId));
    if (!p || taken) personId = null;
  }
  const done = await db
    .update(treeMembers)
    .set({ status: "active", role, personId, decidedBy: me.id })
    .where(and(eq(treeMembers.treeId, me.treeId), eq(treeMembers.userId, userId), eq(treeMembers.status, "pending")))
    .returning({ u: treeMembers.userId });
  if (!done.length) return { error: "This request was already decided." };
  // Make it their current family if they have none yet.
  await db
    .update(users)
    .set({ currentTreeId: me.treeId })
    .where(and(eq(users.id, userId), sql`(${users.currentTreeId} is null or not exists (select 1 from tree_members tm where tm.user_id = ${users.id} and tm.tree_id = ${users.currentTreeId} and tm.status = 'active'))`));
  await notify(
    me.treeId,
    [userId],
    `${me.name} approved your request to join ${tree?.name ?? "the family"}.${personId ? "" : " Find yourself on the tree, or add yourself."}`,
    personId ? "/tree" : "/me",
  );
  revalidatePath("/", "layout");
  return {};
}

/**
 * Claim the family tree that existed before accounts, if it has no members, by entering the old
 * family password (APP_PASSWORD). Without it, nobody could reach that tree; with it, only whoever
 * set up the site can, never a stranger who signs up first.
 */
export async function claimOrphanedFamily(_prev: JoinState, fd: FormData): Promise<JoinState> {
  const me = await requireAccount();
  if (!familyPasswordSet()) return { error: "Claiming isn’t switched on for this site." };
  if (!(await allow("claimUser", me.id))) return { error: "Too many tries. Wait an hour and try again." };
  if (!(await checkFamilyPassword(String(fd.get("password") ?? "")))) return { error: "That family password is not right." };
  const treeId = await db.transaction(async (tx) => {
    // One claim at a time, so two people can't both claim the same tree.
    await tx.execute(sql`lock table ${treeMembers} in share row exclusive mode`);
    const [orphan] = await tx
      .select({ id: trees.id })
      .from(trees)
      .where(sql`not exists (select 1 from ${treeMembers} tm where tm.tree_id = ${trees.id} and tm.status = 'active')
        and exists (select 1 from ${people} p where p.tree_id = ${trees.id})`)
      .orderBy(trees.createdAt)
      .limit(1);
    if (!orphan) return null;
    await tx
      .insert(treeMembers)
      .values({ treeId: orphan.id, userId: me.id, role: "owner", status: "active" })
      .onConflictDoUpdate({ target: [treeMembers.treeId, treeMembers.userId], set: { role: "owner", status: "active" } });
    await tx.update(users).set({ currentTreeId: orphan.id }).where(eq(users.id, me.id));
    return orphan.id;
  });
  if (!treeId) return { error: "There is no unclaimed family tree any more." };
  revalidatePath("/", "layout");
  redirect("/me");
}
