import "server-only";
import { and, asc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { MAX_MESSAGE, tidyMessage } from "@/lib/board";
import type { SessionUser } from "@/server/auth";
import { isFamilyHead } from "@/server/governance";
import { allow } from "@/server/limits";
import { familyAccounts } from "@/server/members";
import { notify } from "@/server/notices";
import { mediaUrl } from "@/server/tree";

/**
 * A family's message board. Every member can read and write on it, whatever their role on the tree.
 * People edit and delete their own messages; family heads can delete any, and pin posts to the top.
 * Every query here is scoped to one family.
 */

const { boardHearts, boardPosts, notifications, people, treeMembers, trees, users } = schema;
type Member = SessionUser & { treeId: string };

const UUID = /^[0-9a-f-]{36}$/i;
const pathOf = (postId: string) => `/board/${postId}`;
const GONE = "That message was deleted.";

export const PAGE = 20;
const MAX_SHOWN = 400;

export interface BoardMessage {
  id: string;
  body: string;
  /** Null: their account was deleted. */
  author: { name: string; personId: string | null; photoUrl: string | null } | null;
  mine: boolean;
  canDelete: boolean;
  createdAt: string;
  edited: boolean;
  /** Names of everyone else who put a heart on it, and whether the reader did. */
  hearts: string[];
  hearted: boolean;
}

export interface BoardPost extends BoardMessage {
  pinned: boolean;
  /** Something here the reader has a notice about and hasn't opened. */
  fresh: boolean;
  replies: BoardMessage[];
}

/** Posts for the board: pinned first, then whichever were written or replied to most recently. */
export async function loadBoard(me: Member, show = PAGE) {
  const limit = Math.min(Math.max(PAGE, Math.floor(show) || PAGE), MAX_SHOWN);
  const rows = await db
    .select()
    .from(boardPosts)
    .where(and(eq(boardPosts.treeId, me.treeId), isNull(boardPosts.parentId)))
    .orderBy(
      sql`${boardPosts.pinnedAt} desc nulls last`,
      sql`coalesce((select max(r.created_at) from board_posts r where r.parent_id = ${boardPosts.id}), ${boardPosts.createdAt}) desc`,
    )
    .limit(limit + 1);
  const canModerate = await isFamilyHead(me, me.treeId);
  return { posts: await withDetails(me, rows.slice(0, limit), canModerate), more: rows.length > limit && limit < MAX_SHOWN, canModerate };
}

/** One post with all its replies, or null if it isn't on this family's board. */
export async function loadPost(me: Member, id: string) {
  const row = await find(me.treeId, id);
  if (!row || row.parentId) return null;
  const canModerate = await isFamilyHead(me, me.treeId);
  const [post] = await withDetails(me, [row], canModerate);
  return { post, canModerate };
}

async function withDetails(me: Member, posts: (typeof boardPosts.$inferSelect)[], canModerate: boolean): Promise<BoardPost[]> {
  if (!posts.length) return [];
  const replies = await db
    .select()
    .from(boardPosts)
    .where(inArray(boardPosts.parentId, posts.map((p) => p.id)))
    .orderBy(asc(boardPosts.createdAt));
  const all = [...posts, ...replies];
  const authorIds = [...new Set(all.flatMap((p) => p.authorId ?? []))];
  const [authors, hearts, unread] = await Promise.all([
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
      .where(inArray(boardHearts.postId, all.map((p) => p.id)))
      .orderBy(asc(users.name)),
    db.select({ href: notifications.href }).from(notifications).where(unreadBoardNotices(me)),
  ]);
  const byId = new Map(authors.map((a) => [a.id, { name: a.name, personId: a.personId, photoUrl: a.photo ? mediaUrl(a.photo) : null }]));
  const fresh = new Set(unread.map((n) => n.href));
  const shape = (p: (typeof all)[number]): BoardMessage => {
    const loved = hearts.filter((h) => h.postId === p.id);
    const mine = p.authorId === me.id;
    return {
      id: p.id,
      body: p.body,
      author: (p.authorId && byId.get(p.authorId)) || null,
      mine,
      canDelete: mine || canModerate,
      createdAt: p.createdAt.toISOString(),
      edited: !!p.editedAt,
      hearts: loved.filter((h) => h.userId !== me.id).map((h) => h.name),
      hearted: loved.some((h) => h.userId === me.id),
    };
  };
  return posts.map((p) => ({
    ...shape(p),
    pinned: !!p.pinnedAt,
    fresh: fresh.has(pathOf(p.id)),
    replies: replies.filter((r) => r.parentId === p.id).map(shape),
  }));
}

async function find(treeId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [p] = await db.select().from(boardPosts).where(and(eq(boardPosts.id, id), eq(boardPosts.treeId, treeId)));
  return p ?? null;
}

async function findOrThrow(treeId: string, id: string) {
  const p = await find(treeId, id);
  if (!p) throw new Error(GONE);
  return p;
}

function checked(raw: string) {
  const body = tidyMessage(raw);
  if (!body) throw new Error("Write something first.");
  if (body.length > MAX_MESSAGE) throw new Error(`That’s too long. Keep it under ${MAX_MESSAGE.toLocaleString("en-GB")} characters.`);
  return body;
}

/** Post on the board, or reply to a post. The people it concerns get a notice, without what was written. */
export async function writeMessage(me: Member, raw: string, parentId: string | null = null) {
  const body = checked(raw);
  const parent = parentId ? await findOrThrow(me.treeId, parentId) : null;
  if (parent?.parentId) throw new Error("Reply to the message it belongs to instead.");
  if (!(await allow("boardUser", me.id))) throw new Error("That’s a lot of messages in a short time. Wait a few minutes and try again.");
  const [row] = await db
    .insert(boardPosts)
    .values({ treeId: me.treeId, authorId: me.id, parentId: parent?.id ?? null, body })
    .returning({ id: boardPosts.id });

  const [[tree], members] = await Promise.all([db.select({ name: trees.name }).from(trees).where(eq(trees.id, me.treeId)), familyAccounts(me.treeId)]);
  const others = members.map((m) => m.id).filter((id) => id !== me.id);
  if (!parent) {
    await tell(me.treeId, others, `${me.name} wrote on the message board in ${tree.name}.`, pathOf(row.id));
    return row.id;
  }
  const replied = await db.selectDistinct({ id: boardPosts.authorId }).from(boardPosts).where(eq(boardPosts.parentId, parent.id));
  const involved = new Set(replied.map((r) => r.id));
  await tell(me.treeId, others.filter((id) => id === parent.authorId), `${me.name} replied to your message in ${tree.name}.`, pathOf(parent.id));
  await tell(
    me.treeId,
    others.filter((id) => id !== parent.authorId && involved.has(id)),
    `${me.name} also replied to a message in ${tree.name}.`,
    pathOf(parent.id),
  );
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
  const p = await findOrThrow(me.treeId, id);
  if (p.authorId !== me.id) throw new Error("You can only change your own messages.");
  const body = checked(raw);
  if (body !== p.body) await db.update(boardPosts).set({ body, editedAt: new Date() }).where(eq(boardPosts.id, p.id));
}

/** Deleting a post takes its replies with it, and the notices that pointed at it. */
export async function deleteMessage(me: Member, id: string) {
  const p = await find(me.treeId, id);
  if (!p) return; // already gone
  if (p.authorId !== me.id && !(await isFamilyHead(me, me.treeId))) throw new Error("Only the person who wrote it or a family head can delete it.");
  await db.transaction(async (tx) => {
    await tx.delete(boardPosts).where(eq(boardPosts.id, p.id));
    if (!p.parentId) await tx.delete(notifications).where(and(eq(notifications.treeId, me.treeId), eq(notifications.href, pathOf(p.id))));
  });
}

export async function pinMessage(me: Member, id: string, pinned: boolean) {
  if (!(await isFamilyHead(me, me.treeId))) throw new Error("Only a family head can pin messages.");
  const p = await findOrThrow(me.treeId, id);
  if (p.parentId) throw new Error("Only whole conversations can be pinned.");
  await db.update(boardPosts).set({ pinnedAt: pinned ? new Date() : null }).where(eq(boardPosts.id, p.id));
}

export async function setHeart(me: Member, id: string, on: boolean) {
  const p = await findOrThrow(me.treeId, id);
  if (on) await db.insert(boardHearts).values({ postId: p.id, userId: me.id }).onConflictDoNothing();
  else await db.delete(boardHearts).where(and(eq(boardHearts.postId, p.id), eq(boardHearts.userId, me.id)));
}

const unreadBoardNotices = (me: Member) =>
  and(eq(notifications.userId, me.id), eq(notifications.treeId, me.treeId), isNull(notifications.readAt), like(notifications.href, "/board/%"));

/** They have seen these posts, so the notices about them are read. Returns whether there were any. */
export async function markSeen(me: Member, postIds: string[]) {
  if (!postIds.length) return false;
  const rows = await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(unreadBoardNotices(me), inArray(notifications.href, postIds.slice(0, MAX_SHOWN).map(pathOf))))
    .returning({ id: notifications.id });
  return rows.length > 0;
}

/** For the family's backup file: who wrote what, by name rather than by account. */
export async function exportBoard(treeId: string) {
  return db
    .select({
      id: boardPosts.id,
      parentId: boardPosts.parentId,
      author: users.name,
      body: boardPosts.body,
      pinnedAt: boardPosts.pinnedAt,
      editedAt: boardPosts.editedAt,
      createdAt: boardPosts.createdAt,
    })
    .from(boardPosts)
    .leftJoin(users, eq(users.id, boardPosts.authorId))
    .where(eq(boardPosts.treeId, treeId))
    .orderBy(asc(boardPosts.createdAt));
}
