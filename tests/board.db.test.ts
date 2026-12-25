import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { and, eq, isNull } from "drizzle-orm";

/** The family message board. Uses a real, migrated database: TEST_DATABASE_URL=postgres://… npm test. */
const url = process.env.TEST_DATABASE_URL;

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {}, connection: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

describe.skipIf(!url)("message board", async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  process.env.SESSION_SECRET ??= "test-secret-for-the-board";
  const { db, pool, schema } = await import("@/db");
  const board = await import("@/server/board");
  const { deleteAccount } = await import("@/server/account-deletion");
  const { users, trees, treeMembers, notifications, boardPosts, boardHearts } = schema;
  type Role = "owner" | "editor" | "viewer";

  async function family(name = "Moss family") {
    const [t] = await db.insert(trees).values({ name, surname: "Moss" }).returning();
    const member = async (who: string, role: Role, status: "active" | "pending" = "active") => {
      const [u] = await db.insert(users).values({ name: who, email: `${randomUUID()}@example.com`, passwordHash: "x", currentTreeId: t.id }).returning();
      await db.insert(treeMembers).values({ treeId: t.id, userId: u.id, role, status });
      return { id: u.id, email: u.email, name: who, sessionVersion: 1, treeId: t.id, role, personId: null, emailVerified: true };
    };
    return { t, member, ona: await member("Ona", "owner"), ed: await member("Ed", "editor"), vi: await member("Vi", "viewer") };
  }
  const unread = (userId: string) => db.select().from(notifications).where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));

  afterAll(async () => {
    await pool.end();
  });

  it("lets every member write, and tells the active others without quoting the message", async () => {
    const f = await family();
    const waiting = await f.member("Pat", "editor", "pending");
    const id = await board.writeMessage(f.vi, "  The secret picnic is on Sunday ");
    const { posts, canModerate } = await board.loadBoard(f.ed);
    expect(canModerate).toBe(false);
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({ id, body: "The secret picnic is on Sunday", mine: false, canDelete: false, fresh: true, author: { name: "Vi" } });
    const [n] = await unread(f.ona.id);
    expect(n.href).toBe(`/board/${id}`);
    expect(n.text).not.toContain("picnic");
    expect(await unread(f.vi.id)).toHaveLength(0);
    expect(await unread(waiting.id)).toHaveLength(0);
  });

  it("keeps families apart", async () => {
    const [a, b] = [await family(), await family("Other Moss family")];
    const id = await board.writeMessage(a.ed, "Only for us");
    expect((await board.loadBoard(b.ona)).posts).toHaveLength(0);
    expect(await board.loadPost(b.ona, id)).toBeNull();
    await expect(board.writeMessage(b.ona, "Hello", id)).rejects.toThrow("deleted");
    await expect(board.editMessage(b.ona, id, "x")).rejects.toThrow("deleted");
    await expect(board.setHeart(b.ona, id, true)).rejects.toThrow("deleted");
    await expect(board.pinMessage(b.ona, id, true)).rejects.toThrow("deleted");
    await board.deleteMessage(b.ona, id);
    expect((await board.loadBoard(a.ona)).posts.map((p) => p.body)).toEqual(["Only for us"]);
    expect(await board.exportBoard(b.t.id)).toEqual([]);
  });

  it("tells only the people in a conversation about replies, once until they read it", async () => {
    const f = await family();
    const di = await f.member("Di", "editor");
    const id = await board.writeMessage(f.ona, "Who remembers the boat?");
    await board.markSeen(f.ed, [id]);
    await board.markSeen(f.vi, [id]);
    await board.markSeen(di, [id]);
    await board.writeMessage(f.ed, "I do", id);
    await board.writeMessage(f.vi, "Me too", id);
    await board.writeMessage(f.vi, "It was blue", id);
    expect((await unread(f.ona.id)).map((n) => n.text)).toEqual(["Ed replied to your message in Moss family."]);
    expect((await unread(f.ed.id)).map((n) => n.text)).toEqual(["Vi also replied to a message in Moss family."]);
    expect(await unread(di.id)).toHaveLength(0);
    const { post } = (await board.loadPost(f.ona, id))!;
    expect(post.replies.map((r) => r.body)).toEqual(["I do", "Me too", "It was blue"]);
    expect(await board.markSeen(f.ona, [id])).toBe(true);
    expect(await board.markSeen(f.ona, [id])).toBe(false);
    await expect(board.writeMessage(f.ed, "nested", post.replies[0].id)).rejects.toThrow();
  });

  it("lets people change their own messages, and heads delete and pin any", async () => {
    const f = await family();
    const id = await board.writeMessage(f.ed, "Firts");
    await expect(board.editMessage(f.ona, id, "Mine now")).rejects.toThrow("your own");
    await expect(board.deleteMessage(f.vi, id)).rejects.toThrow("family head");
    await expect(board.pinMessage(f.ed, id, true)).rejects.toThrow("family head");
    await board.editMessage(f.ed, id, "First");
    const later = await board.writeMessage(f.vi, "Second");
    expect((await board.loadBoard(f.ona)).posts.map((p) => p.body)).toEqual(["Second", "First"]);
    await board.writeMessage(f.vi, "Reply", id);
    expect((await board.loadBoard(f.ona)).posts.map((p) => p.body)).toEqual(["First", "Second"]);
    await board.pinMessage(f.ona, later, true);
    const { posts } = await board.loadBoard(f.ona);
    expect(posts.map((p) => [p.body, p.pinned, p.edited])).toEqual([["Second", true, false], ["First", false, true]]);
    await board.deleteMessage(f.ona, id);
    expect(await db.select().from(boardPosts).where(eq(boardPosts.treeId, f.t.id))).toHaveLength(1);
    expect((await unread(f.vi.id)).filter((n) => n.href === `/board/${id}`)).toHaveLength(0);
  });

  it("refuses empty and endless messages, and too many at once", async () => {
    const f = await family();
    await expect(board.writeMessage(f.ed, " \n ")).rejects.toThrow("something");
    await expect(board.writeMessage(f.ed, "x".repeat(4001))).rejects.toThrow("too long");
    for (let i = 0; i < 30; i++) await board.writeMessage(f.ed, `m${i}`);
    await expect(board.writeMessage(f.ed, "one more")).rejects.toThrow("a lot of messages");
    const first = await board.loadBoard(f.ona);
    expect([first.posts.length, first.more]).toEqual([20, true]);
    const all = await board.loadBoard(f.ona, 40);
    expect([all.posts.length, all.more]).toEqual([30, false]);
  });

  it("keeps messages without the name when an account is deleted", async () => {
    const f = await family();
    const id = await board.writeMessage(f.ed, "Remember me");
    await board.setHeart(f.ed, id, true);
    await board.setHeart(f.ona, id, true);
    await board.setHeart(f.ona, id, true);
    expect(await deleteAccount(f.ed.id, "Ed", [])).toEqual({});
    const [p] = (await board.loadBoard(f.ona)).posts;
    expect(p).toMatchObject({ body: "Remember me", author: null, hearted: true, hearts: [] });
    expect(await db.select().from(boardHearts).where(eq(boardHearts.postId, id))).toHaveLength(1);
  });
});
