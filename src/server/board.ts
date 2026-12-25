import "server-only";
import { and, asc, eq, exists, inArray, isNull, like, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/db";
import { MAX_MESSAGE, MAX_REASON, tidyMessage, type Target } from "@/lib/board";
import type { SessionUser } from "@/server/auth";
import { familyHeads, leadersOf, loadBranches, type BranchWithMembers } from "@/server/governance";
import { allow } from "@/server/limits";
import { familyAccounts } from "@/server/members";
import { notify } from "@/server/notices";
import { mediaUrl } from "@/server/tree";

/**
 * A family's message board. Every member can write on it, whatever their role on the tree.
 *
 * Who can read a conversation (a post and its replies):
 * - "family": every member;
 * - "branch": members linked to someone in the branch (smaller branches inside it included), and its head and second;
 * - "heads": the family's heads;
 * - whoever wrote the post, always;
 * - if its branch was removed, only those who wrote in it, so that never shows it to more people.
 * Being an owner makes no difference: owners see a branch's posts only if they're in it. The one exception is a
 * report, which lets whoever handles it read that conversation until it is dealt with.
 *
 * `usuallySees` and `handlesReport` below are the only places this is decided. Every read and write goes through them.
 */

const { boardHearts, boardPosts, boardReports, notifications, people, treeMembers, trees, users } = schema;
type Member = SessionUser & { treeId: string };
type Row = typeof boardPosts.$inferSelect;

const UUID = /^[0-9a-f-]{36}$/i;
const pathOf = (postId: string) => `/board/${postId}`;
const reportPathOf = (postId: string) => `/board/${postId}?reported=1`;
const GONE = "That message was deleted, or isn’t for you.";

export const PAGE = 20;
const MAX_SHOWN = 400;

/* ---------- Who sees what ---------- */

interface Access {
  isHead: boolean;
  soleOwnerId: string | null;
  branches: (BranchWithMembers & { name: string; belongs: boolean; leads: boolean })[];
  accounts: Awaited<ReturnType<typeof familyAccounts>>;
  headIds: Set<string>;
}

const inBranch = (b: BranchWithMembers, u: { id: string; personId: string | null }) => (!!u.personId && b.members.has(u.personId)) || leadersOf(b).includes(u.id);

async function accessOf(me: Member): Promise<Access> {
  const [{ list, graph }, accounts, heads] = await Promise.all([loadBranches(me.treeId), familyAccounts(me.treeId), familyHeads(me.treeId)]);
  const headIds = new Set(heads.map((h) => h.id));
  const owners = accounts.filter((a) => a.role === "owner");
  return {
    accounts,
    headIds,
    isHead: headIds.has(me.id),
    soleOwnerId: owners.length === 1 ? owners[0].id : null,
    branches: list
      .map((b) => ({
        ...b,
        name: `${graph.people.get(b.rootPersonId)?.name ?? "Unknown"} branch`,
        belongs: inBranch(b, me),
        // Its own head and second, and those of any branch around it.
        leads: list.some((outer) => leadersOf(outer).includes(me.id) && outer.members.has(b.rootPersonId)),
      }))
      .sort((a, b) => b.members.size - a.members.size || a.name.localeCompare(b.name)),
  };
}

const reply = alias(boardPosts, "reply");
const reported = alias(boardPosts, "reported");

/** On a post: may this member read it without any report? */
function usuallySees(me: Member, a: Access): SQL {
  const mine = a.branches.filter((b) => b.belongs).map((b) => b.id);
  return or(
    eq(boardPosts.audience, "family"),
    eq(boardPosts.authorId, me.id),
    mine.length ? and(eq(boardPosts.audience, "branch"), inArray(boardPosts.branchId, mine)) : undefined,
    a.isHead ? eq(boardPosts.audience, "heads") : undefined,
    and(
      eq(boardPosts.audience, "branch"),
      isNull(boardPosts.branchId),
      exists(db.select({ x: sql`1` }).from(reply).where(and(eq(reply.parentId, boardPosts.id), eq(reply.authorId, me.id)))),
    ),
  )!;
}

/** Owners handle reports, except about their own messages. If the only owner wrote it, the other family heads do. */
function handlesReport(me: Member, a: Access, message: { authorId: typeof boardPosts.authorId | typeof reported.authorId }): SQL {
  const notMine = sql`${message.authorId} is distinct from ${me.id}`;
  if (me.role === "owner") return notMine;
  if (a.isHead && a.soleOwnerId) return and(notMine, eq(message.authorId, a.soleOwnerId))!;
  return sql`false`;
}

/** On a post: is there an open report in this conversation that this member handles? */
const hasReportFor = (me: Member, a: Access) =>
  exists(
    db
      .select({ x: sql`1` })
      .from(boardReports)
      .innerJoin(reported, eq(reported.id, boardReports.messageId))
      .where(and(or(eq(reported.id, boardPosts.id), eq(reported.parentId, boardPosts.id)), isNull(boardReports.closedAt), handlesReport(me, a, reported))),
  );

/** The post with this id and whether they see it only because of a report, or null if it isn't for them. */
async function findPost(me: Member, a: Access, id: string) {
  if (!UUID.test(id)) return null;
  const [r] = await db
    .select({ post: boardPosts, usual: sql<boolean>`${usuallySees(me, a)}` })
    .from(boardPosts)
    .where(and(eq(boardPosts.id, id), eq(boardPosts.treeId, me.treeId), isNull(boardPosts.parentId), or(usuallySees(me, a), hasReportFor(me, a))));
  return r ?? null;
}

/** A post or reply, with the post it belongs to, if they may read it. */
async function findMessage(me: Member, a: Access, id: string) {
  if (!UUID.test(id)) return null;
  const [message] = await db.select().from(boardPosts).where(and(eq(boardPosts.id, id), eq(boardPosts.treeId, me.treeId)));
  const found = message && (await findPost(me, a, message.parentId ?? message.id));
  return found ? { message, ...found } : null;
}

/** For taking part (replying, hearts, pinning, reporting): seeing it because of a report isn't enough. */
async function findUsual(me: Member, a: Access, id: string) {
  const found = await findMessage(me, a, id);
  if (!found?.usual) throw new Error(GONE);
  return found;
}

/** Pin it, and delete any message in it: family heads, and for a branch also its leaders, among those who can read it. */
function canModerate(a: Access, post: Row, usual: boolean) {
  return usual && (a.isHead || (post.audience === "branch" && !!a.branches.find((b) => b.id === post.branchId)?.leads));
}

/** Members who can read a post now, apart from its author. */
function readersOf(a: Access, audience: Row["audience"], branchId: string | null) {
  if (audience === "family") return a.accounts;
  if (audience === "heads") return a.accounts.filter((u) => a.headIds.has(u.id));
  const b = a.branches.find((x) => x.id === branchId);
  return b ? a.accounts.filter((u) => inBranch(b, u)) : [];
}

/* ---------- Reading ---------- */

export interface TargetOption {
  id: Target;
  label: string;
  /** Names of everyone else who will see it. */
  readers: string[];
  canAnnounce: boolean;
}

/** Who this member can write to: the family, branches they're in or that lie inside one they lead, and the family's heads. */
function targetsFor(me: Member, a: Access): TargetOption[] {
  const names = (audience: Row["audience"], branchId: string | null = null) =>
    readersOf(a, audience, branchId)
      .filter((u) => u.id !== me.id)
      .map((u) => u.name);
  return [
    { id: "family", label: "Whole family", readers: names("family"), canAnnounce: a.isHead },
    ...a.branches
      .filter((b) => b.belongs || b.leads)
      .map((b) => ({ id: b.id, label: b.name, readers: names("branch", b.id), canAnnounce: a.isHead || b.leads })),
    { id: "heads", label: "Family heads only", readers: names("heads"), canAnnounce: false },
  ];
}

export interface BoardMessage {
  id: string;
  body: string;
  /** Null: their account was deleted. */
  author: { name: string; personId: string | null; photoUrl: string | null } | null;
  mine: boolean;
  canDelete: boolean;
  canReport: boolean;
  createdAt: string;
  edited: boolean;
  /** Names of everyone else who put a heart on it, and whether the reader did. */
  hearts: string[];
  hearted: boolean;
  /** Open reports, for whoever handles them. */
  reports: { by: string; reason: string }[];
}

export interface BoardPost extends BoardMessage {
  audience: Row["audience"];
  /** Who can see it, in words. */
  audienceLabel: string;
  announcement: boolean;
  pinned: boolean;
  canPin: boolean;
  /** They can read this only because it was reported, and can't take part. */
  viaReport: boolean;
  /** Something here the reader has a notice about and hasn't opened. */
  fresh: boolean;
  replies: BoardMessage[];
}

/** Posts this member may read: reported ones they handle, then pinned, then whichever were written or replied to most recently. */
export async function loadBoard(me: Member, show = PAGE) {
  const limit = Math.min(Math.max(PAGE, Math.floor(show) || PAGE), MAX_SHOWN);
  const a = await accessOf(me);
  const rows = await db
    .select({ post: boardPosts, usual: sql<boolean>`${usuallySees(me, a)}` })
    .from(boardPosts)
    .where(and(eq(boardPosts.treeId, me.treeId), isNull(boardPosts.parentId), or(usuallySees(me, a), hasReportFor(me, a))))
    .orderBy(
      sql`${hasReportFor(me, a)} desc`,
      sql`${boardPosts.pinnedAt} desc nulls last`,
      sql`coalesce((select max(r.created_at) from board_posts r where r.parent_id = ${boardPosts.id}), ${boardPosts.createdAt}) desc`,
    )
    .limit(limit + 1);
  return { posts: await withDetails(me, a, rows.slice(0, limit)), more: rows.length > limit && limit < MAX_SHOWN, targets: targetsFor(me, a) };
}

/** One post with all its replies, or null if there is no such post for this member. */
export async function loadPost(me: Member, id: string) {
  const a = await accessOf(me);
  const found = await findPost(me, a, id);
  return found ? (await withDetails(me, a, [found]))[0] : null;
}

async function withDetails(me: Member, a: Access, found: { post: Row; usual: boolean }[]): Promise<BoardPost[]> {
  if (!found.length) return [];
  const replies = await db
    .select()
    .from(boardPosts)
    .where(inArray(boardPosts.parentId, found.map((f) => f.post.id)))
    .orderBy(asc(boardPosts.createdAt));
  const all = [...found.map((f) => f.post), ...replies];
  const ids = all.map((p) => p.id);
  const authorIds = [...new Set(all.flatMap((p) => p.authorId ?? []))];
  const [authors, hearts, unread, reports] = await Promise.all([
    // Someone who left the family keeps their name on what they wrote, but no longer links to a person.
    authorIds.length
      ? db
          .select({ id: users.id, name: users.name, personId: people.id, photo: people.profileMediaId })
          .from(users)
          .leftJoin(treeMembers, and(eq(treeMembers.userId, users.id), eq(treeMembers.treeId, me.treeId), eq(treeMembers.status, "active")))
          .leftJoin(people, eq(people.id, treeMembers.personId))
          .where(inArray(users.id, authorIds))
      : [],
    db
      .select({ postId: boardHearts.postId, userId: boardHearts.userId, name: users.name })
      .from(boardHearts)
      .innerJoin(users, eq(users.id, boardHearts.userId))
      .where(inArray(boardHearts.postId, ids))
      .orderBy(asc(users.name)),
    db.select({ href: notifications.href }).from(notifications).where(unreadBoardNotices(me)),
    openReports(me, a, ids),
  ]);
  const byId = new Map(authors.map((u) => [u.id, { name: u.name, personId: u.personId, photoUrl: u.photo ? mediaUrl(u.photo) : null }]));
  const fresh = new Set(unread.map((n) => n.href));
  const shape = (p: Row, usual: boolean, moderates: boolean): BoardMessage => {
    const loved = hearts.filter((h) => h.postId === p.id);
    const mine = p.authorId === me.id;
    const about = reports.filter((r) => r.messageId === p.id);
    const canDelete = mine || moderates || about.length > 0;
    return {
      id: p.id,
      body: p.body,
      author: (p.authorId && byId.get(p.authorId)) || null,
      mine,
      canDelete,
      canReport: usual && !canDelete,
      createdAt: p.createdAt.toISOString(),
      edited: !!p.editedAt,
      hearts: loved.filter((h) => h.userId !== me.id).map((h) => h.name),
      hearted: loved.some((h) => h.userId === me.id),
      reports: about.map((r) => ({ by: r.by, reason: r.reason })),
    };
  };
  return found.map(({ post: p, usual }) => {
    const moderates = canModerate(a, p, usual);
    return {
      ...shape(p, usual, moderates),
      audience: p.audience,
      audienceLabel:
        p.audience === "family" ? "Whole family" : p.audience === "heads" ? "Family heads" : (a.branches.find((b) => b.id === p.branchId)?.name ?? "A branch that was removed"),
      announcement: p.announcement,
      pinned: !!p.pinnedAt,
      canPin: moderates,
      viaReport: !usual,
      fresh: fresh.has(pathOf(p.id)) || fresh.has(reportPathOf(p.id)),
      replies: replies.filter((r) => r.parentId === p.id).map((r) => shape(r, usual, moderates)),
    };
  });
}

/* ---------- Writing ---------- */

function checked(raw: string) {
  const body = tidyMessage(raw);
  if (!body) throw new Error("Write something first.");
  if (body.length > MAX_MESSAGE) throw new Error(`That’s too long. Keep it under ${MAX_MESSAGE.toLocaleString("en-GB")} characters.`);
  return body;
}

async function limitWriting(me: Member) {
  if (!(await allow("boardUser", me.id))) throw new Error("That’s a lot of messages in a short time. Wait a few minutes and try again.");
}

async function treeName(treeId: string) {
  const [t] = await db.select({ name: trees.name }).from(trees).where(eq(trees.id, treeId));
  return t.name;
}

/** Start a conversation. Only the people it is for get a notice, which says who wrote but not what. */
export async function writePost(me: Member, raw: string, to: Target = "family", announcement = false) {
  const body = checked(raw);
  const a = await accessOf(me);
  const target = targetsFor(me, a).find((t) => t.id === to);
  if (!target) throw new Error("You can’t write to that group any more. Pick another and try again.");
  if (announcement && !target.canAnnounce) throw new Error("Only a head can make an announcement.");
  await limitWriting(me);
  const audience: Row["audience"] = to === "family" || to === "heads" ? to : "branch";
  const branchId = audience === "branch" ? to : null;
  const [row] = await db
    .insert(boardPosts)
    .values({ treeId: me.treeId, authorId: me.id, body, audience, branchId, announcement })
    .returning({ id: boardPosts.id });
  const group = audience === "heads" ? "the family heads" : audience === "branch" ? `the ${target.label}` : null;
  const did = announcement ? `posted an announcement${group ? ` for ${group}` : ""}` : group ? `wrote to ${group}` : "wrote on the message board";
  const readers = readersOf(a, audience, branchId).map((u) => u.id);
  await tell(me.treeId, readers.filter((id) => id !== me.id), `${me.name} ${did} in ${await treeName(me.treeId)}.`, pathOf(row.id));
  return row.id;
}

/** Reply to a post. It goes to the same people as the post; those taking part get a notice. */
export async function writeReply(me: Member, raw: string, postId: string) {
  const body = checked(raw);
  const a = await accessOf(me);
  const { message, post } = await findUsual(me, a, postId);
  if (message.parentId) throw new Error("Reply to the message it belongs to instead.");
  await limitWriting(me);
  const [row] = await db.insert(boardPosts).values({ treeId: me.treeId, authorId: me.id, parentId: post.id, body }).returning({ id: boardPosts.id });

  const replied = await db.selectDistinct({ id: boardPosts.authorId }).from(boardPosts).where(eq(boardPosts.parentId, post.id));
  const involved = new Set(replied.map((r) => r.id));
  // Only members who can still read it. With its branch gone, that is everyone who wrote in it.
  const readers = post.audience === "branch" && !post.branchId ? a.accounts : readersOf(a, post.audience, post.branchId);
  const others = readers.map((u) => u.id).filter((id) => id !== me.id && id !== post.authorId && involved.has(id));
  const name = await treeName(me.treeId);
  if (post.authorId !== me.id && a.accounts.some((u) => u.id === post.authorId)) {
    await tell(me.treeId, [post.authorId!], `${me.name} replied to your message in ${name}.`, pathOf(post.id));
  }
  await tell(me.treeId, others, `${me.name} also replied to a message in ${name}.`, pathOf(post.id));
  return row.id;
}

/** One unread notice per conversation is enough, so a lively one doesn't fill the inbox. */
async function tell(treeId: string, userIds: string[], text: string, href: string) {
  if (!userIds.length) return;
  const waiting = await db
    .select({ id: notifications.userId })
    .from(notifications)
    .where(and(inArray(notifications.userId, userIds), eq(notifications.href, href), isNull(notifications.readAt)));
  const told = new Set(waiting.map((w) => w.id));
  await notify(treeId, userIds.filter((id) => !told.has(id)), text, href);
}

export async function editMessage(me: Member, id: string, raw: string) {
  const { message: p } = await findUsual(me, await accessOf(me), id);
  if (p.authorId !== me.id) throw new Error("You can only change your own messages.");
  const body = checked(raw);
  if (body !== p.body) await db.update(boardPosts).set({ body, editedAt: new Date() }).where(eq(boardPosts.id, p.id));
}

/** Deleting a post takes its replies with it, and the notices that pointed at it. */
export async function deleteMessage(me: Member, id: string) {
  const a = await accessOf(me);
  const found = await findMessage(me, a, id);
  if (!found) return; // already gone
  const { message: p, post, usual } = found;
  const reports = await openReports(me, a, [p.id]);
  if (p.authorId !== me.id && !canModerate(a, post, usual) && !reports.length) throw new Error("Only the person who wrote it or a head can delete it.");
  await db.transaction(async (tx) => {
    await tx.delete(boardPosts).where(eq(boardPosts.id, p.id));
    if (!p.parentId) await tx.delete(notifications).where(and(eq(notifications.treeId, me.treeId), inArray(notifications.href, [pathOf(p.id), reportPathOf(p.id)])));
  });
  if (reports.length) {
    await notify(me.treeId, reports.map((r) => r.reporterId).filter((x) => x !== me.id), `The message you reported in ${await treeName(me.treeId)} was deleted.`, "/board");
  }
}

export async function pinMessage(me: Member, id: string, pinned: boolean) {
  const a = await accessOf(me);
  const { message: p, post, usual } = await findUsual(me, a, id);
  if (!canModerate(a, post, usual)) throw new Error("Only a head can pin messages.");
  if (p.parentId) throw new Error("Only whole conversations can be pinned.");
  await db.update(boardPosts).set({ pinnedAt: pinned ? new Date() : null }).where(eq(boardPosts.id, p.id));
}

export async function setHeart(me: Member, id: string, on: boolean) {
  const { message: p } = await findUsual(me, await accessOf(me), id);
  if (on) await db.insert(boardHearts).values({ postId: p.id, userId: me.id }).onConflictDoNothing();
  else await db.delete(boardHearts).where(and(eq(boardHearts.postId, p.id), eq(boardHearts.userId, me.id)));
}

/* ---------- Reports ---------- */

/** Open reports on these messages that this member handles. */
async function openReports(me: Member, a: Access, messageIds: string[]) {
  if (!messageIds.length) return [];
  return db
    .select({ messageId: boardReports.messageId, reporterId: boardReports.reporterId, by: users.name, reason: boardReports.reason })
    .from(boardReports)
    .innerJoin(boardPosts, eq(boardPosts.id, boardReports.messageId))
    .innerJoin(users, eq(users.id, boardReports.reporterId))
    .where(and(inArray(boardReports.messageId, messageIds), eq(boardPosts.treeId, me.treeId), isNull(boardReports.closedAt), handlesReport(me, a, boardPosts)))
    .orderBy(asc(boardReports.createdAt));
}

/** Ask an owner to look at a message. They can then read the whole conversation until they've dealt with it. */
export async function reportMessage(me: Member, id: string, rawReason: string) {
  const reason = tidyMessage(rawReason).slice(0, MAX_REASON);
  if (!reason) throw new Error("Say what’s wrong with it, so they know what to look for.");
  const a = await accessOf(me);
  const { message: p, post } = await findUsual(me, a, id);
  if (p.authorId === me.id) throw new Error("This is your own message. You can edit or delete it.");
  const owners = a.accounts.filter((u) => u.role === "owner" && u.id !== p.authorId);
  // As in handlesReport: with no owner but the author, it falls to the other family heads.
  const handlers = owners.length ? owners : a.accounts.filter((u) => a.headIds.has(u.id) && u.id !== p.authorId);
  if (!handlers.some((u) => u.id !== me.id)) throw new Error("Nobody else in the family can look into this one. Write to us with the form on the privacy page instead.");
  if (!(await allow("reportUser", me.id))) throw new Error("You’ve reported a lot in a short time. Try again in an hour.");
  const [row] = await db.insert(boardReports).values({ messageId: p.id, reporterId: me.id, reason }).onConflictDoNothing().returning({ id: boardReports.messageId });
  if (!row) throw new Error("You’ve already reported this message.");
  await tell(me.treeId, handlers.map((u) => u.id).filter((x) => x !== me.id), `Someone reported a message in ${await treeName(me.treeId)}. Please take a look.`, reportPathOf(post.id));
}

/** The message can stay. This ends the access that the report gave. */
export async function keepReported(me: Member, id: string) {
  const a = await accessOf(me);
  const reports = UUID.test(id) ? await openReports(me, a, [id]) : [];
  if (!reports.length) return; // someone else dealt with it
  await db
    .update(boardReports)
    .set({ closedAt: new Date() })
    .where(and(eq(boardReports.messageId, id), isNull(boardReports.closedAt)));
  await notify(me.treeId, reports.map((r) => r.reporterId).filter((x) => x !== me.id), `The message you reported in ${await treeName(me.treeId)} was looked at and kept.`, "/board");
}

/* ---------- Notices and backup ---------- */

const unreadBoardNotices = (me: Member) =>
  and(eq(notifications.userId, me.id), eq(notifications.treeId, me.treeId), isNull(notifications.readAt), like(notifications.href, "/board/%"));

/** They have seen these posts, so the notices about them are read. Returns whether there were any. */
export async function markSeen(me: Member, postIds: string[]) {
  if (!postIds.length) return false;
  const hrefs = postIds.slice(0, MAX_SHOWN).flatMap((id) => [pathOf(id), reportPathOf(id)]);
  const rows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(unreadBoardNotices(me), inArray(notifications.href, hrefs)))
    .returning({ id: notifications.id });
  return rows.length > 0;
}

/** For the backup file: the conversations this member can read, with authors by name rather than by account. */
export async function exportBoard(me: Member) {
  const a = await accessOf(me);
  const posts = await db
    .select({ id: boardPosts.id })
    .from(boardPosts)
    .where(and(eq(boardPosts.treeId, me.treeId), isNull(boardPosts.parentId), usuallySees(me, a)));
  if (!posts.length) return [];
  const ids = posts.map((p) => p.id);
  const rows = await db
    .select({ p: boardPosts, author: users.name })
    .from(boardPosts)
    .leftJoin(users, eq(users.id, boardPosts.authorId))
    .where(or(inArray(boardPosts.id, ids), inArray(boardPosts.parentId, ids)))
    .orderBy(asc(boardPosts.createdAt));
  return rows.map(({ p, author }) => ({
    id: p.id,
    parentId: p.parentId,
    author,
    ...(p.parentId ? {} : { audience: p.audience, branchId: p.branchId, announcement: p.announcement, pinnedAt: p.pinnedAt }),
    body: p.body,
    editedAt: p.editedAt,
    createdAt: p.createdAt,
  }));
}
