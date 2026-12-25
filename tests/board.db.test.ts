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
  const { users, trees, treeMembers, notifications, boardPosts, boardHearts, boardReports, branches, people, families, familyChildren } = schema;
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
    const id = await board.writePost(f.vi, "  The secret picnic is on Sunday ");
    const { posts } = await board.loadBoard(f.ed);
    expect(posts[0].canPin).toBe(false);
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
    const id = await board.writePost(a.ed, "Only for us");
    expect((await board.loadBoard(b.ona)).posts).toHaveLength(0);
    expect(await board.loadPost(b.ona, id)).toBeNull();
    await expect(board.writeReply(b.ona, "Hello", id)).rejects.toThrow("deleted");
    await expect(board.editMessage(b.ona, id, "x")).rejects.toThrow("deleted");
    await expect(board.setHeart(b.ona, id, true)).rejects.toThrow("deleted");
    await expect(board.pinMessage(b.ona, id, true)).rejects.toThrow("deleted");
    await expect(board.reportMessage(b.ona, id, "x")).rejects.toThrow("deleted");
    await board.keepReported(b.ona, id);
    await board.deleteMessage(b.ona, id);
    expect((await board.loadBoard(a.ona)).posts.map((p) => p.body)).toEqual(["Only for us"]);
    expect(await board.exportBoard(b.ona)).toEqual([]);
  });

  it("tells only the people in a conversation about replies, once until they read it", async () => {
    const f = await family();
    const di = await f.member("Di", "editor");
    const id = await board.writePost(f.ona, "Who remembers the boat?");
    await board.markSeen(f.ed, [id]);
    await board.markSeen(f.vi, [id]);
    await board.markSeen(di, [id]);
    await board.writeReply(f.ed, "I do", id);
    await board.writeReply(f.vi, "Me too", id);
    await board.writeReply(f.vi, "It was blue", id);
    expect((await unread(f.ona.id)).map((n) => n.text)).toEqual(["Ed replied to your message in Moss family."]);
    expect((await unread(f.ed.id)).map((n) => n.text)).toEqual(["Vi also replied to a message in Moss family."]);
    expect(await unread(di.id)).toHaveLength(0);
    const post = (await board.loadPost(f.ona, id))!;
    expect(post.replies.map((r) => r.body)).toEqual(["I do", "Me too", "It was blue"]);
    expect(await board.markSeen(f.ona, [id])).toBe(true);
    expect(await board.markSeen(f.ona, [id])).toBe(false);
    await expect(board.writeReply(f.ed, "nested", post.replies[0].id)).rejects.toThrow();
  });

  it("lets people change their own messages, and heads delete and pin any", async () => {
    const f = await family();
    const id = await board.writePost(f.ed, "Firts");
    await expect(board.editMessage(f.ona, id, "Mine now")).rejects.toThrow("your own");
    await expect(board.deleteMessage(f.vi, id)).rejects.toThrow("head");
    await expect(board.pinMessage(f.ed, id, true)).rejects.toThrow("head");
    await board.editMessage(f.ed, id, "First");
    const later = await board.writePost(f.vi, "Second");
    expect((await board.loadBoard(f.ona)).posts.map((p) => p.body)).toEqual(["Second", "First"]);
    await board.writeReply(f.vi, "Reply", id);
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
    await expect(board.writePost(f.ed, " \n ")).rejects.toThrow("something");
    await expect(board.writePost(f.ed, "x".repeat(4001))).rejects.toThrow("too long");
    for (let i = 0; i < 30; i++) await board.writePost(f.ed, `m${i}`);
    await expect(board.writePost(f.ed, "one more")).rejects.toThrow("a lot of messages");
    const first = await board.loadBoard(f.ona);
    expect([first.posts.length, first.more]).toEqual([20, true]);
    const all = await board.loadBoard(f.ona, 40);
    expect([all.posts.length, all.more]).toEqual([30, false]);
  });

  it("keeps messages without the name when an account is deleted", async () => {
    const f = await family();
    const id = await board.writePost(f.ed, "Remember me");
    await board.setHeart(f.ed, id, true);
    await board.setHeart(f.ona, id, true);
    await board.setHeart(f.ona, id, true);
    expect(await deleteAccount(f.ed.id, "Ed", [])).toEqual({});
    const [p] = (await board.loadBoard(f.ona)).posts;
    expect(p).toMatchObject({ body: "Remember me", author: null, hearted: true, hearts: [] });
    expect(await db.select().from(boardHearts).where(eq(boardHearts.postId, id))).toHaveLength(1);
  });

  /**
   * Peter's branch: Peter, his child Ruth, Ruth's child Sam, and Peter's other child Tom. Ruth's branch is inside it.
   * Peter and Ruth lead theirs. Una is related to nobody here; Ona owns the family and isn't on the tree.
   */
  async function branchy() {
    const f = await family("Hale family");
    const linked = async (who: string, role: Role = "editor") => {
      const [p] = await db.insert(people).values({ treeId: f.t.id, givenName: who, surname: "Hale" }).returning();
      const m = await f.member(who, role);
      await db.update(treeMembers).set({ personId: p.id }).where(eq(treeMembers.userId, m.id));
      return { ...m, personId: p.id };
    };
    const [peter, ruth, sam, tom, una] = [await linked("Peter"), await linked("Ruth"), await linked("Sam", "viewer"), await linked("Tom"), await linked("Una")];
    const child = async (parent: string, ...kids: string[]) => {
      const [fam] = await db.insert(families).values({ treeId: f.t.id, partner1Id: parent }).returning();
      for (const k of kids) await db.insert(familyChildren).values({ familyId: fam.id, childId: k });
    };
    await child(peter.personId, ruth.personId, tom.personId);
    await child(ruth.personId, sam.personId);
    const branch = async (m: typeof peter) => (await db.insert(branches).values({ treeId: f.t.id, rootPersonId: m.personId, headUserId: m.id }).returning())[0].id;
    const [big, small] = [await branch(peter), await branch(ruth)];
    const everyone = { ona: f.ona, ed: f.ed, vi: f.vi, peter, ruth, sam, tom, una };
    /** Who can read it: checked through the board, the post's own page and the backup, which must agree. */
    const readers = async (id: string) => {
      const out: string[] = [];
      for (const [name, m] of Object.entries(everyone)) {
        const page = !!(await board.loadPost(m, id));
        expect((await board.loadBoard(m)).posts.some((p) => p.id === id)).toBe(page);
        expect((await board.exportBoard(m)).some((p) => p.id === id)).toBe(page);
        if (page) out.push(name);
      }
      return out;
    };
    const told = async (id: string) => {
      const out: string[] = [];
      for (const [name, m] of Object.entries(everyone)) if ((await unread(m.id)).some((n) => n.href === `/board/${id}`)) out.push(name);
      return out;
    };
    return { ...f, ...everyone, big, small, readers, told };
  }
  type Branchy = Awaited<ReturnType<typeof branchy>>;
  const targetIds = async (m: Branchy["peter"] | Branchy["ona"]) => (await board.loadBoard(m)).targets.map((t) => t.id);

  it("shows and announces a branch's posts to that branch only, not to the owner", async () => {
    const f = await branchy();
    const big = await board.writePost(f.tom, "For all of Peter's side", f.big);
    expect(await f.readers(big)).toEqual(["peter", "ruth", "sam", "tom"]);
    expect(await f.told(big)).toEqual(["peter", "ruth", "sam"]);
    const small = await board.writePost(f.sam, "Just us", f.small);
    expect(await f.readers(small)).toEqual(["ruth", "sam"]);
    expect(await f.told(small)).toEqual(["ruth"]);
    // Whoever can't read it can't do anything with it either.
    for (const m of [f.ona, f.peter, f.una]) {
      await expect(board.writeReply(m, "hi", small)).rejects.toThrow("isn’t for you");
      await expect(board.setHeart(m, small, true)).rejects.toThrow("isn’t for you");
      await expect(board.pinMessage(m, small, true)).rejects.toThrow("isn’t for you");
      await expect(board.reportMessage(m, small, "nosy")).rejects.toThrow("isn’t for you");
      await board.deleteMessage(m, small);
    }
    expect(await f.readers(small)).toEqual(["ruth", "sam"]);
    const reply = await board.writeReply(f.ruth, "A reply is just as private", small);
    await expect(board.setHeart(f.ona, reply, true)).rejects.toThrow("isn’t for you");
    expect(await board.loadPost(f.ona, reply)).toBeNull();
  });

  it("lets heads write down to branches inside theirs, and nobody write to a branch that isn't theirs", async () => {
    const f = await branchy();
    expect(await targetIds(f.peter)).toEqual(["family", f.big, f.small, "heads"]);
    expect(await targetIds(f.sam)).toEqual(["family", f.big, f.small, "heads"]);
    expect(await targetIds(f.tom)).toEqual(["family", f.big, "heads"]);
    expect(await targetIds(f.ona)).toEqual(["family", "heads"]);
    const down = await board.writePost(f.peter, "Ruth's lot, can you bring chairs?", f.small);
    expect(await f.readers(down)).toEqual(["peter", "ruth", "sam"]);
    await expect(board.writePost(f.tom, "x", f.small)).rejects.toThrow("can’t write to that group");
    await expect(board.writePost(f.ona, "x", f.big)).rejects.toThrow("can’t write to that group");
    await expect(board.writePost(f.tom, "x", randomUUID())).rejects.toThrow("can’t write to that group");
    await expect(board.writePost(f.tom, "x", "nonsense")).rejects.toThrow("can’t write to that group");
  });

  it("keeps a word with the family heads between them and whoever wrote it", async () => {
    const f = await branchy();
    // Ona owns the family and Peter leads its top branch; Ruth's branch is inside his, so she isn't a family head.
    const id = await board.writePost(f.vi, "Something is wrong on the tree", "heads");
    expect(await f.readers(id)).toEqual(["ona", "vi", "peter"]);
    expect(await f.told(id)).toEqual(["ona", "peter"]);
    await board.writeReply(f.peter, "Thanks, I'll fix it", id);
    expect((await unread(f.vi.id)).map((n) => n.text)).toEqual(["Peter replied to your message in Hale family."]);
  });

  it("lets only heads announce and pin, within what they lead", async () => {
    const f = await branchy();
    await expect(board.writePost(f.tom, "x", "family", true)).rejects.toThrow("Only a head");
    await expect(board.writePost(f.sam, "x", f.small, true)).rejects.toThrow("Only a head");
    await expect(board.writePost(f.ruth, "x", f.big, true)).rejects.toThrow("Only a head");
    const id = await board.writePost(f.ruth, "Lunch on Sunday", f.small, true);
    expect((await board.loadPost(f.sam, id))!).toMatchObject({ announcement: true, audienceLabel: "Ruth Hale branch", canPin: false });
    expect((await unread(f.sam.id))[0].text).toBe("Ruth posted an announcement for the Ruth Hale branch in Hale family.");
    await expect(board.pinMessage(f.sam, id, true)).rejects.toThrow("Only a head");
    await board.pinMessage(f.ruth, id, true);
    const byTom = await board.writePost(f.tom, "x", f.big);
    await expect(board.deleteMessage(f.ruth, byTom)).rejects.toThrow("or a head");
    await board.deleteMessage(f.peter, byTom);
    expect(await f.readers(byTom)).toEqual([]);
  });

  it("a report lets the owner read that one conversation until it's dealt with", async () => {
    const f = await branchy();
    const id = await board.writePost(f.sam, "The thing", f.big);
    const other = await board.writePost(f.sam, "Unrelated", f.big);
    const rude = await board.writeReply(f.tom, "Something rude", id);
    await expect(board.reportMessage(f.sam, rude, "  ")).rejects.toThrow("what’s wrong");
    await expect(board.reportMessage(f.tom, rude, "me")).rejects.toThrow("your own");
    await board.reportMessage(f.sam, rude, "That was unkind");
    await expect(board.reportMessage(f.sam, rude, "Again")).rejects.toThrow("already reported");
    expect((await unread(f.ona.id)).map((n) => n.href)).toEqual([`/board/${id}?reported=1`]);

    const seen = (await board.loadPost(f.ona, id))!;
    expect(seen).toMatchObject({ viaReport: true, canPin: false, canDelete: false, fresh: true });
    expect(seen.replies[0]).toMatchObject({ canDelete: true, reports: [{ by: "Sam", reason: "That was unkind" }] });
    expect((await board.loadBoard(f.ona)).posts.map((p) => p.id)).toEqual([id]);
    expect(await board.loadPost(f.ona, other)).toBeNull();
    // Reading it is all the report allows, and it stays out of the owner's backup.
    await expect(board.writeReply(f.ona, "hi", id)).rejects.toThrow();
    await expect(board.setHeart(f.ona, id, true)).rejects.toThrow();
    await expect(board.deleteMessage(f.ona, id)).rejects.toThrow("or a head");
    expect(await board.exportBoard(f.ona)).toEqual([]);
    // Nobody else learns of it, least of all its author.
    for (const m of [f.tom, f.peter]) expect((await board.loadPost(m, id))!.replies[0].reports).toEqual([]);
    expect(await board.loadPost(f.una, id)).toBeNull();
    await board.keepReported(f.tom, rude);

    await board.keepReported(f.ona, rude);
    expect(await board.loadPost(f.ona, id)).toBeNull();
    expect((await board.loadPost(f.sam, id))!.replies).toHaveLength(1);
    expect((await unread(f.sam.id)).some((n) => n.text.includes("looked at and kept"))).toBe(true);

    await board.reportMessage(f.ruth, rude, "I agree with Sam");
    await board.deleteMessage(f.ona, rude);
    expect((await board.loadPost(f.sam, id))!.replies).toHaveLength(0);
    expect(await board.loadPost(f.ona, id)).toBeNull();
    expect((await unread(f.ruth.id)).some((n) => n.text.includes("was deleted"))).toBe(true);
    expect(await db.select().from(boardReports).where(eq(boardReports.messageId, rude))).toHaveLength(0);
  });

  it("sends a report about the only owner to the other heads, or says nobody can take it", async () => {
    const f = await branchy();
    const id = await board.writePost(f.ona, "From the owner");
    await board.reportMessage(f.una, id, "Not nice");
    expect((await board.loadPost(f.ona, id))!.reports).toEqual([]);
    expect((await board.loadPost(f.peter, id))!.reports).toHaveLength(1);
    expect((await board.loadPost(f.ruth, id))!.reports).toEqual([]);
    const plain = await family();
    const alone = await board.writePost(plain.ona, "From the owner");
    await expect(board.reportMessage(plain.ed, alone, "Not nice")).rejects.toThrow("Nobody else");
  });

  it("never shows a removed branch's posts to more people", async () => {
    const f = await branchy();
    const id = await board.writePost(f.sam, "Between us", f.big);
    await board.writeReply(f.tom, "Yes", id);
    await db.delete(branches).where(eq(branches.id, f.big));
    expect(await f.readers(id)).toEqual(["sam", "tom"]);
    expect((await board.loadPost(f.tom, id))!.audienceLabel).toBe("A branch that was removed");
    await board.markSeen(f.sam, [id]);
    await board.writeReply(f.tom, "Still here", id);
    expect(await f.told(id)).toEqual(expect.arrayContaining(["sam"]));
  });

  it("follows who is in the branch now", async () => {
    const f = await branchy();
    const id = await board.writePost(f.ruth, "Hello branch", f.small);
    await db.update(treeMembers).set({ personId: null }).where(eq(treeMembers.userId, f.sam.id));
    expect(await board.loadPost({ ...f.sam, personId: null }, id)).toBeNull();
    // Leading it is enough, linked or not.
    await db.update(branches).set({ secondUserId: f.ed.id }).where(eq(branches.id, f.small));
    expect(await f.readers(id)).toContain("ed");
  });
});
