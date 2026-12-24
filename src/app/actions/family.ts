"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireAccount, requireUser } from "@/server/auth";
import { canApproveIn, canApproveRequest, decideChange, eligibleMembers, governingBranch, leadersOf, loadBranches, markAllRead, requestLink } from "@/server/governance";
import { notify } from "@/server/notices";
import { answerClaim, cancelSuccession, castVote, claimHeadship, respondToSuccession, revokeSuccession, startElection } from "@/server/succession";
import { branchMembers } from "@/lib/branches";
import { membership } from "@/server/members";
import { displayName, getTree } from "@/server/tree";

const { branches, changeRequests, treeMembers, people } = schema;

export interface FamilyState {
  error?: string;
  ok?: string;
}

const done = () => revalidatePath("/", "layout");
const msg = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

async function branchOrThrow(branchId: string) {
  const tree = await getTree();
  const { list, graph } = await loadBranches(tree.id);
  const b = list.find((x) => x.id === branchId);
  if (!b) throw new Error("That branch no longer exists.");
  return { tree, b, name: graph.people.get(b.rootPersonId)?.name ?? "this" };
}

/* ---------- You on the tree ---------- */

/** "This is me": link your account to a person. Needs the branch head's approval if the person is in a led branch. */
export async function linkMe(personId: string): Promise<FamilyState> {
  const user = await requireUser("viewer");
  const tree = await getTree();
  const [p] = await db.select().from(people).where(and(eq(people.id, personId), eq(people.treeId, tree.id)));
  if (!p) return { error: "Person not found." };
  const [taken] = await db.select({ id: treeMembers.userId }).from(treeMembers).where(eq(treeMembers.personId, personId));
  if (taken && taken.id !== user.id) return { error: "Someone else’s account is already linked to this person." };
  if (user.personId === personId) return {};
  const outcome = await requestLink(user, tree.id, personId, displayName(p));
  done();
  redirect(`/people/${personId}${outcome.queued ? "?linking=1" : ""}`);
}

/** A family head or owner undoes a wrong "this is me". */
export async function unlinkAccount(personId: string): Promise<FamilyState> {
  const me = await requireUser();
  const tree = await getTree();
  const [m] = await db
    .select()
    .from(treeMembers)
    .where(and(eq(treeMembers.treeId, tree.id), eq(treeMembers.personId, personId)));
  if (!m) return {};
  if (m.userId === me.id) return { error: "Use “That’s not me” on your account page." };
  if (m.role === "owner" && me.role !== "owner") return { error: "Only an owner can unlink an owner." };
  const branch = await governingBranch(tree.id, personId);
  if (me.role !== "owner" && !(await canApproveRequest(me, tree.id, branch?.id ?? null))) {
    return { error: "Only a family head or owner can unlink someone." };
  }
  await db.update(treeMembers).set({ personId: null }).where(and(eq(treeMembers.treeId, tree.id), eq(treeMembers.userId, m.userId)));
  const [p] = await db.select().from(people).where(eq(people.id, personId));
  await notify(tree.id, [m.userId], `${me.name} unlinked your account from ${p ? displayName(p) : "a person"} on the tree. Find yourself again, or add yourself.`, "/me");
  done();
  return {};
}

export async function unlinkMe() {
  const user = await requireUser("viewer");
  await db.update(treeMembers).set({ personId: null }).where(and(eq(treeMembers.treeId, user.treeId), eq(treeMembers.userId, user.id)));
  done();
}

/* ---------- Branches ---------- */

export async function createBranch(_prev: FamilyState, fd: FormData): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  const rootPersonId = String(fd.get("rootPersonId") ?? "");
  const headUserId = String(fd.get("headUserId") ?? "") || null;
  const { list, graph } = await loadBranches(tree.id);
  if (!graph.has(rootPersonId)) return { error: "Pick who the branch starts from." };
  if (list.some((b) => b.rootPersonId === rootPersonId)) return { error: "There is already a branch starting from that person." };
  // Owners can make any branch; a head can make branches inside their own.
  const inside = list.filter((b) => b.members.has(rootPersonId));
  if (user.role !== "owner" && !inside.some((b) => leadersOf(b).includes(user.id))) {
    return { error: "Only an owner, or the head of a branch this one sits inside, can create it." };
  }
  if (headUserId) {
    const members = branchMembers(graph, rootPersonId);
    const u = await membership(tree.id, headUserId);
    if (!u || u.status !== "active" || !u.personId || !members.has(u.personId) || u.role === "viewer") {
      return { error: "The head must be an editor or owner who is linked to someone in this branch." };
    }
  }
  const [b] = await db.insert(branches).values({ treeId: tree.id, rootPersonId, headUserId }).returning();
  if (headUserId) {
    await notify(tree.id, [headUserId], `${user.name} made you head of the ${graph.people.get(rootPersonId)?.name} branch.`, `/family/${b.id}`);
  }
  done();
  redirect(`/family/${b.id}`);
}

export async function deleteBranch(branchId: string) {
  const me = await requireUser("owner");
  await db.delete(branches).where(and(eq(branches.id, branchId), eq(branches.treeId, me.treeId)));
  done();
  redirect("/family");
}

/** Set the head (owners, or a head above this branch) or the second (also this branch's head). */
export async function setLeader(branchId: string, role: "head" | "second", fd: FormData): Promise<FamilyState> {
  try {
    await setLeaderInner(branchId, role, fd);
  } catch (e) {
    return { error: msg(e) };
  }
  return {};
}

async function setLeaderInner(branchId: string, role: "head" | "second", fd: FormData) {
  const user = await requireUser();
  const { tree, b, name } = await branchOrThrow(branchId);
  const userId = String(fd.get("userId") ?? "") || null;
  const isHead = b.headUserId === user.id;
  const aboveOrOwner = user.role === "owner" || ((await canApproveIn(user, tree.id, b.id)) && !leadersOf(b).includes(user.id));
  if (role === "head" && !isHead && !aboveOrOwner) throw new Error("Only the head, an owner, or a head above can hand over this role.");
  if (role === "second" && !isHead && !aboveOrOwner) throw new Error("Only the head can choose their second.");
  if (userId) {
    const eligible = await eligibleMembers(tree.id, b);
    if (!eligible.some((u) => u.id === userId)) throw new Error("Pick someone linked to a person in this branch.");
  }
  if (role === "head") {
    await db
      .update(branches)
      .set({ headUserId: userId, secondUserId: b.secondUserId === userId ? null : b.secondUserId, updatedAt: new Date() })
      .where(eq(branches.id, b.id));
    if (userId) await notify(tree.id, [userId], `${user.name} made you head of the ${name} branch.`, `/family/${b.id}`);
  } else {
    if (userId && userId === b.headUserId) throw new Error("The head can’t also be the second.");
    await db.update(branches).set({ secondUserId: userId, updatedAt: new Date() }).where(eq(branches.id, b.id));
    if (userId) await notify(tree.id, [userId], `${user.name} made you second for the ${name} branch. You can approve edits there too.`, `/family/${b.id}`);
  }
  done();
}

/** The head steps down; their second (if any) takes over. */
export async function stepDown(branchId: string) {
  const user = await requireUser();
  const { tree, b, name } = await branchOrThrow(branchId);
  if (b.headUserId === user.id) {
    await db.update(branches).set({ headUserId: b.secondUserId, secondUserId: null, updatedAt: new Date() }).where(eq(branches.id, b.id));
    if (b.secondUserId) await notify(tree.id, [b.secondUserId], `${user.name} stepped down, so you are now head of the ${name} branch.`, `/family/${b.id}`);
  } else if (b.secondUserId === user.id) {
    await db.update(branches).set({ secondUserId: null, updatedAt: new Date() }).where(eq(branches.id, b.id));
    await notify(tree.id, [b.headUserId], `${user.name} stepped down as second of the ${name} branch.`, `/family/${b.id}`);
  }
  done();
}

/* ---------- Approvals ---------- */

export async function decide(changeId: string, approve: boolean): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  const [cr] = await db.select().from(changeRequests).where(eq(changeRequests.id, changeId));
  if (!cr) return { error: "That request no longer exists." };
  return run(() => decideChange(user, tree.id, cr, approve));
}

export async function withdraw(changeId: string) {
  const user = await requireUser("viewer");
  await db
    .update(changeRequests)
    .set({ status: "withdrawn", decidedAt: new Date() })
    .where(and(eq(changeRequests.id, changeId), eq(changeRequests.requestedBy, user.id), eq(changeRequests.status, "pending")));
  done();
}

/* ---------- Succession ---------- */

async function run(fn: () => Promise<void>): Promise<FamilyState> {
  try {
    await fn();
  } catch (e) {
    return { error: msg(e) };
  }
  done();
  return {};
}

export async function claimHead(branchId: string): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  return run(() => claimHeadship(user, tree.id, branchId));
}

export async function callVote(branchId: string): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  return run(() => startElection(user, tree.id, branchId));
}

export async function vote(successionId: string, candidateId: string): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  return run(() => castVote(user, tree.id, successionId, candidateId));
}

export async function answerHeadClaim(successionId: string, approve: boolean): Promise<FamilyState> {
  const user = await requireUser("viewer");
  const tree = await getTree();
  return run(() => answerClaim(user, tree.id, successionId, approve));
}

export async function answerSuccession(successionId: string, accept: boolean): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  return run(() => respondToSuccession(user, tree.id, successionId, accept));
}

export async function cancelChangeOfHead(successionId: string): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  return run(() => cancelSuccession(user, tree.id, successionId));
}

export async function revokeChangeOfHead(successionId: string): Promise<FamilyState> {
  const user = await requireUser();
  const tree = await getTree();
  return run(() => revokeSuccession(user, tree.id, successionId));
}

/* ---------- Inbox ---------- */

export async function readAll() {
  const user = await requireAccount();
  await markAllRead(user.id);
  done();
}
