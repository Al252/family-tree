import "server-only";
import { cache } from "react";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Branch, ChangeRequest } from "@/db/schema";
import { branchMembers, branchesContaining } from "@/lib/branches";
import { FamilyGraph } from "@/lib/tree-layout";
import type { SessionUser } from "@/server/auth";
import { familyAccounts } from "@/server/members";
import { notify } from "@/server/notices";
import { loadGraph } from "@/server/tree";
import {
  applyCreatePerson,
  applyDeleteMedia,
  applyDeletePerson,
  applyLinkAccount,
  applyRemoveParentLink,
  applyRemovePartnerLink,
  applyUpdateAbout,
  applyUpdatePerson,
  type Fields,
} from "@/server/mutations";

/**
 * Family heads: who must approve an edit, and the notifications that go with it.
 *
 * An edit to a person is governed by the innermost branch containing them that has a head or second.
 * It applies straight away when made by the tree's owner, by the head or second of any branch containing
 * that person (heads manage everyone below them too), or by someone editing their own linked profile.
 * Otherwise it waits as a change request. People outside every branch are edited directly, as before.
 */

const { branches, changeRequests, notifications, users } = schema;

export type BranchWithMembers = Branch & { members: Set<string> };

/** Branches with their members, read fresh. Use this where branch leaders may just have changed. */
export async function loadBranchesFresh(treeId: string): Promise<{ list: BranchWithMembers[]; graph: FamilyGraph }> {
  const [rows, data] = await Promise.all([db.select().from(branches).where(eq(branches.treeId, treeId)), loadGraph(treeId)]);
  const graph = new FamilyGraph(data.people, data.families);
  return { list: rows.map((b) => ({ ...b, members: branchMembers(graph, b.rootPersonId) })), graph };
}

/** The same, once per request. Pages settle due successions before their first read, so this is current. */
export const loadBranches = cache(loadBranchesFresh);

export function leadersOf(b: Pick<Branch, "headUserId" | "secondUserId">) {
  return [b.headUserId, b.secondUserId].filter((x): x is string => !!x);
}

export async function governingBranch(treeId: string, personId: string) {
  const { list } = await loadBranches(treeId);
  return branchesContaining(list, personId).find((b) => leadersOf(b).length > 0) ?? null;
}

/** Can this user change this person without asking anyone? */
export async function canEditDirectly(user: SessionUser, treeId: string, personId: string | null, opts: { selfEdit?: boolean } = {}) {
  if (user.role === "owner" || !personId) return true;
  if (opts.selfEdit && user.personId === personId) return true;
  const { list } = await loadBranches(treeId);
  const containing = branchesContaining(list, personId);
  if (!containing.some((b) => leadersOf(b).length > 0)) return true;
  return containing.some((b) => leadersOf(b).includes(user.id));
}

/** Can this user approve requests in this branch? Its head and second, heads of any branch above it, and owners. */
export async function canApproveIn(user: SessionUser, treeId: string, branchId: string) {
  const { list } = await loadBranches(treeId);
  const b = list.find((x) => x.id === branchId);
  if (!b) return false; // not this family's branch
  if (user.role === "owner") return true;
  // Its own leaders, or leaders of any branch that contains this branch's root (and so everyone in it).
  return list.some((outer) => leadersOf(outer).includes(user.id) && outer.members.has(b.rootPersonId));
}

/** Can this user decide a request? One with no branch (a "this is me" outside every led branch) goes to the family heads. */
export async function canApproveRequest(user: SessionUser, treeId: string, branchId: string | null) {
  if (user.treeId !== treeId) return false;
  return branchId ? canApproveIn(user, treeId, branchId) : isFamilyHead(user, treeId);
}

/**
 * "This is me" always needs someone to confirm it: the head or second of the person's branch, or the family heads when
 * they are in no led branch. Owners, and anyone who could approve it themselves, link straight away.
 */
export async function requestLink(user: SessionUser, treeId: string, personId: string, personName: string) {
  const branch = await governingBranch(treeId, personId);
  if (user.role === "owner" || (await canApproveRequest(user, treeId, branch?.id ?? null))) {
    await applyLinkAccount(treeId, user.id, personId);
    return { queued: false as const };
  }
  await db
    .update(changeRequests)
    .set({ status: "withdrawn", decidedAt: new Date() })
    .where(and(eq(changeRequests.requestedBy, user.id), eq(changeRequests.kind, "linkAccount"), eq(changeRequests.status, "pending")));
  const summary = `link their account to ${personName} (“this is me”)`;
  await db.insert(changeRequests).values({
    treeId,
    branchId: branch?.id ?? null,
    personId,
    requestedBy: user.id,
    kind: "linkAccount",
    payload: { userId: user.id, personId },
    summary,
  });
  const approvers = branch ? leadersOf(branch) : (await familyHeads(treeId)).map((h) => h.id);
  await notify(treeId, approvers, `${user.name} says they are ${personName} on the tree. Please confirm it.`, "/inbox");
  return { queued: true as const };
}

export type ChangeKind =
  | "createPerson"
  | "updatePerson"
  | "updateAbout"
  | "deletePerson"
  | "removeParentLink"
  | "removePartnerLink"
  | "deleteMedia"
  | "linkAccount";

type Payloads = {
  createPerson: { fields: Fields; linkUserId?: string | null };
  updatePerson: { personId: string; fields: Fields };
  updateAbout: { personId: string; about: string };
  deletePerson: { personId: string };
  removeParentLink: { familyId: string; childId: string };
  removePartnerLink: { familyId: string; personId: string };
  deleteMedia: { mediaId: string };
  linkAccount: { userId: string; personId: string };
};

export async function applyChange<K extends ChangeKind>(treeId: string, kind: K, payload: Payloads[K]): Promise<string | null> {
  const p = payload as Payloads[ChangeKind] & Record<string, never>;
  switch (kind) {
    case "createPerson":
      return applyCreatePerson(treeId, p.fields, p.linkUserId);
    case "updatePerson":
      await applyUpdatePerson(treeId, p.personId, p.fields);
      break;
    case "updateAbout":
      await applyUpdateAbout(treeId, p.personId, p.about);
      break;
    case "deletePerson":
      await applyDeletePerson(treeId, p.personId);
      break;
    case "removeParentLink":
      await applyRemoveParentLink(treeId, p.familyId, p.childId);
      break;
    case "removePartnerLink":
      await applyRemovePartnerLink(treeId, p.familyId, p.personId);
      break;
    case "deleteMedia":
      await applyDeleteMedia(p.mediaId);
      break;
    case "linkAccount":
      await applyLinkAccount(treeId, p.userId, p.personId);
      break;
  }
  return null;
}

/**
 * Apply an edit now if the user may, or file it for the branch head. Returns whether it was queued,
 * and for a direct createPerson, the new person's id.
 */
export async function gateChange<K extends ChangeKind>(
  user: SessionUser,
  treeId: string,
  req: { kind: K; personId: string | null; payload: Payloads[K]; summary: string; selfEdit?: boolean },
): Promise<{ queued: false; result: string | null } | { queued: true; approvers: string[] }> {
  if (await canEditDirectly(user, treeId, req.personId, { selfEdit: req.selfEdit })) {
    return { queued: false, result: await applyChange(treeId, req.kind, req.payload) };
  }
  const branch = (await governingBranch(treeId, req.personId!))!;
  await db.insert(changeRequests).values({
    treeId,
    branchId: branch.id,
    personId: req.personId,
    requestedBy: user.id,
    kind: req.kind,
    payload: req.payload,
    summary: req.summary,
  });
  const approvers = leadersOf(branch);
  await notify(treeId, approvers, `${user.name} asked to ${req.summary}. It needs your approval.`, "/inbox");
  return { queued: true, approvers };
}

/** Pending requests this user can decide, newest first. */
export async function requestsAwaiting(user: SessionUser, treeId: string) {
  const { list } = await loadBranches(treeId);
  const ids: string[] = [];
  for (const b of list) if (await canApproveIn(user, treeId, b.id)) ids.push(b.id);
  const head = await isFamilyHead(user, treeId);
  if (!ids.length && !head) return [];
  const scope = [ids.length ? inArray(changeRequests.branchId, ids) : undefined, head ? isNull(changeRequests.branchId) : undefined];
  return db
    .select({ cr: changeRequests, requester: users.name })
    .from(changeRequests)
    .innerJoin(users, eq(users.id, changeRequests.requestedBy))
    .where(and(eq(changeRequests.treeId, treeId), eq(changeRequests.status, "pending"), or(...scope)))
    .orderBy(desc(changeRequests.createdAt));
}

export async function pendingForPerson(personId: string) {
  return db
    .select({ cr: changeRequests, requester: users.name })
    .from(changeRequests)
    .innerJoin(users, eq(users.id, changeRequests.requestedBy))
    .where(and(eq(changeRequests.status, "pending"), eq(changeRequests.personId, personId)))
    .orderBy(desc(changeRequests.createdAt));
}

export async function myRequests(userId: string) {
  return db
    .select()
    .from(changeRequests)
    .where(eq(changeRequests.requestedBy, userId))
    .orderBy(desc(changeRequests.createdAt))
    .limit(20);
}

export async function decideChange(user: SessionUser, treeId: string, cr: ChangeRequest, approve: boolean) {
  if (cr.status !== "pending") throw new Error("This request was already decided.");
  if (cr.treeId !== treeId || !(await canApproveRequest(user, treeId, cr.branchId))) {
    throw new Error(cr.branchId ? "Only this branch’s head or second can decide this." : "Only a family head can decide this.");
  }
  const claimed = await db
    .update(changeRequests)
    .set({ status: approve ? "applied" : "rejected", decidedBy: user.id, decidedAt: new Date() })
    .where(and(eq(changeRequests.id, cr.id), eq(changeRequests.status, "pending")))
    .returning({ id: changeRequests.id });
  if (!claimed.length) throw new Error("This request was already decided.");
  if (approve) {
    try {
      await applyChange(treeId, cr.kind as ChangeKind, cr.payload as never);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Could not apply.";
      await db.update(changeRequests).set({ status: "failed", error: msg }).where(eq(changeRequests.id, cr.id));
      await notify(treeId, [cr.requestedBy], `Your request to ${cr.summary} was approved by ${user.name} but could not be applied: ${msg}`, "/inbox");
      return;
    }
  }
  // Someone just deleted isn't named again, and has no page to open.
  const deleted = approve && cr.kind === "deletePerson";
  await notify(
    treeId,
    [cr.requestedBy],
    `${user.name} ${approve ? "approved" : "declined"} your request to ${deleted ? "delete someone from the tree" : cr.summary}.`,
    cr.personId && approve && !deleted ? `/people/${cr.personId}` : "/inbox",
  );
}

export async function unreadCount(userId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  return n;
}

export async function listNotifications(userId: string) {
  return db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.createdAt)).limit(50);
}

export async function markAllRead(userId: string) {
  await db.update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
}

/** Accounts linked to someone in the branch who can lead it (editors and owners; viewers can't approve edits). */
export async function eligibleMembers(treeId: string, branch: BranchWithMembers) {
  return (await familyAccounts(treeId)).filter((u) => u.role !== "viewer" && u.personId && branch.members.has(u.personId));
}

/** Once any branch has a head, imports (which touch the whole tree at once) are for owners only. */
export async function importAllowed(user: SessionUser, treeId: string) {
  if (user.role === "owner") return true;
  const { list } = await loadBranches(treeId);
  return !list.some((b) => leadersOf(b).length > 0);
}

/**
 * The family's heads: its owners plus the head and second of each top-level branch (one not inside another).
 * They are shown to people looking for their family, set its place of origin and decide join requests.
 */
export async function familyHeads(treeId: string) {
  const [{ list }, accounts] = await Promise.all([loadBranchesFresh(treeId), familyAccounts(treeId)]);
  const top = list.filter((b) => !list.some((o) => o.id !== b.id && o.members.has(b.rootPersonId) && o.members.size > b.members.size));
  const ids = new Set([...accounts.filter((a) => a.role === "owner").map((a) => a.id), ...top.flatMap(leadersOf)]);
  return accounts.filter((a) => ids.has(a.id));
}

export async function isFamilyHead(user: SessionUser, treeId: string) {
  if (user.treeId === treeId && user.role === "owner") return true;
  return (await familyHeads(treeId)).some((h) => h.id === user.id);
}

/** Who decides a request to join: the family's heads, plus the head and second of the branch the person says they belong to. */
export async function joinApprovers(treeId: string, requestedBranchId: string | null) {
  const heads = (await familyHeads(treeId)).map((h) => h.id);
  if (!requestedBranchId) return heads;
  const { list } = await loadBranchesFresh(treeId);
  const b = list.find((x) => x.id === requestedBranchId);
  return [...new Set([...heads, ...(b ? leadersOf(b) : [])])];
}
