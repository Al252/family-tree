import { randomUUID } from "node:crypto";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

/**
 * These use a real, migrated Postgres database, which they fill with made-up families:
 * TEST_DATABASE_URL=postgres://… npm test. Skipped without it.
 */
const url = process.env.TEST_DATABASE_URL;
const sent: { to: string; subject: string; text: string }[] = [];
const removed: string[] = [];
let refuse = false;
const background: Promise<unknown>[] = [];

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: (fn: () => Promise<unknown>) => void background.push(fn()), connection: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));
vi.mock("nodemailer", () => ({
  default: {
    createTransport: () => ({
      sendMail: async (m: { to: { address: string }; subject: string; text: string }) => {
        if (refuse) throw new Error("refused");
        sent.push({ to: m.to.address, subject: m.subject, text: m.text });
      },
    }),
  },
}));
vi.mock("@/server/storage", () => ({ deleteStored: async (...k: string[]) => void removed.push(...k) }));

describe.skipIf(!url)("pilot features against a database", async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  process.env.SMTP_USER = "test@example.com";
  process.env.SMTP_PASSWORD = "x";
  const { db, pool, schema } = await import("@/db");
  const { notify, deliverWaiting } = await import("@/server/notices");
  const { allow, clearLimit } = await import("@/server/limits");
  const { deleteAccount, deletionPlan, releaseLeadership, removeEmptyFamily } = await import("@/server/account-deletion");
  const { myFamilies, orphanedTrees } = await import("@/server/members");
  const { runDaily } = await import("@/server/daily");
  const { users, trees, treeMembers, people, branches, successions, notifications, media } = schema;

  const settle = async () => {
    while (background.length) await background.shift();
  };
  const user = async (name: string, over: Partial<typeof users.$inferInsert> = {}) =>
    (await db.insert(users).values({ name, email: `${randomUUID()}@example.com`, passwordHash: "x", emailVerifiedAt: new Date(), ...over }).returning())[0];
  const tree = async () => (await db.insert(trees).values({ name: "Hart family", surname: "Hart" }).returning())[0];
  const join = async (treeId: string, userId: string, role: "owner" | "editor") => {
    const [p] = await db.insert(people).values({ treeId, givenName: "P", surname: "Hart" }).returning();
    await db.insert(treeMembers).values({ treeId, userId, role, personId: p.id });
    return p.id;
  };
  const inDays = (d: number) => new Date(Date.now() + d * 24 * 60 * 60 * 1000);
  const mailTo = (u: { email: string }) => sent.filter((m) => m.to === u.email);

  /** Ann heads a branch, Ben is her second, Cat (a child of the root) is about to take over. */
  async function handover(objectionEndsAt: Date) {
    const [ann, ben, cat, t] = [await user("Ann"), await user("Ben"), await user("Cat"), await tree()];
    const root = await join(t.id, ann.id, "owner");
    await join(t.id, ben.id, "editor");
    await join(t.id, cat.id, "editor");
    const [b] = await db.insert(branches).values({ treeId: t.id, rootPersonId: root, headUserId: ann.id, secondUserId: ben.id }).returning();
    const [s] = await db.insert(successions).values({ branchId: b.id, kind: "claim", status: "awaiting_heads", candidateUserId: cat.id, startedBy: cat.id, objectionEndsAt }).returning();
    return { ann, ben, cat, t, b, s };
  }
  const branch = async (id: string) => (await db.select().from(branches).where(eq(branches.id, id)))[0];
  const succession = async (id: string) => (await db.select().from(successions).where(eq(successions.id, id)))[0];

  beforeEach(async () => {
    await settle();
    sent.length = 0;
    removed.length = 0;
    refuse = false;
  });
  afterAll(async () => {
    await pool.end();
  });

  it("bundles everyday notices but sends important ones at once", async () => {
    const u = await user("Dee");
    for (const text of ["one", "two", "three"]) {
      await notify(null, [u.id], text);
      await settle();
    }
    expect(mailTo(u).map((m) => m.subject)).toEqual(["one"]);
    await notify(null, [u.id], "deadline", "/inbox", { important: true });
    await settle();
    expect(mailTo(u).map((m) => m.subject)).toEqual(["one", "deadline"]);
    await db.update(users).set({ lastNoticeEmailAt: inDays(-1) }).where(eq(users.id, u.id));
    await deliverWaiting();
    expect(mailTo(u)).toHaveLength(3);
    expect(mailTo(u)[2].text).toMatch(/• two[\s\S]*• three/);
    await deliverWaiting();
    expect(mailTo(u)).toHaveLength(3);
  });

  it("does not email unconfirmed addresses, and respects the setting except for important ones", async () => {
    const [unconfirmed, off] = [await user("Eve", { emailVerifiedAt: null }), await user("Fay", { emailNotices: false })];
    await notify(null, [unconfirmed.id, off.id], "everyday");
    await notify(null, [unconfirmed.id, off.id], "urgent", "/inbox", { important: true });
    await settle();
    expect(mailTo(unconfirmed)).toHaveLength(0);
    expect(mailTo(off).map((m) => m.subject)).toEqual(["urgent"]);
  });

  it("sends each notice once when two deliveries overlap, and retries failures", async () => {
    const u = await user("Gus");
    refuse = true;
    await notify(null, [u.id], "retry me", "/inbox", { important: true });
    await settle();
    expect(mailTo(u)).toHaveLength(0);
    refuse = false;
    await Promise.all([deliverWaiting(), deliverWaiting(), deliverWaiting()]);
    expect(mailTo(u).map((m) => m.subject)).toEqual(["retry me"]);
  });

  it("reminds the head and second once per stage", async () => {
    const { ann, ben, cat, s } = await handover(inDays(2.5));
    await runDaily();
    await runDaily();
    await settle();
    expect(mailTo(ann)).toHaveLength(1);
    expect(mailTo(ann)[0].text).toContain("Cat becomes head of the P Hart branch");
    expect(mailTo(ben)).toHaveLength(1);
    expect(mailTo(cat)).toHaveLength(0);
    await db.update(successions).set({ objectionEndsAt: inDays(1) }).where(eq(successions.id, s.id));
    await runDaily();
    await settle();
    expect(mailTo(ann)).toHaveLength(2);
  });

  it("settles an overdue change of head without anyone opening the app, and tells the old leaders", async () => {
    const { ann, cat, b, s } = await handover(inDays(-0.1));
    // Cat isn't a descendant of the root, but was accepted as candidate before; settling only applies the result.
    await runDaily();
    await settle();
    expect((await branch(b.id)).headUserId).toBe(cat.id);
    expect((await succession(s.id)).revocableUntil).not.toBeNull();
    expect(mailTo(ann).some((m) => m.text.includes("days to revoke"))).toBe(true);
  });

  it("limits attempts, also when they arrive together", async () => {
    const id = randomUUID();
    const results = await Promise.all(Array.from({ length: 8 }, () => allow("joinUser", id)));
    expect(results.filter(Boolean)).toHaveLength(5);
    await clearLimit("joinUser", id);
    expect(await allow("joinUser", id)).toBe(true);
  });

  it("won't leave a family without an owner", async () => {
    const { ann, t } = await handover(inDays(5));
    expect((await deletionPlan(ann.id)).blocked.map((x) => x.id)).toEqual([t.id]);
    expect((await deleteAccount(ann.id, "Ann", [])).error).toContain("Make someone else an owner");
    expect(await db.select().from(users).where(eq(users.id, ann.id))).toHaveLength(1);
  });

  it("hands a branch to the second, keeps the person on the tree and cancels a bid by whoever leaves", async () => {
    const { ann, ben, cat, t, b, s } = await handover(inDays(5));
    await db.update(treeMembers).set({ role: "owner" }).where(eq(treeMembers.userId, ben.id));
    const before = (await db.select().from(people).where(eq(people.treeId, t.id))).length;
    expect(await deleteAccount(ann.id, "Ann", [])).toEqual({});
    expect(await branch(b.id)).toMatchObject({ headUserId: ben.id, secondUserId: null });
    expect(await db.select().from(people).where(eq(people.treeId, t.id))).toHaveLength(before);
    expect(await deleteAccount(cat.id, "Cat", [])).toEqual({});
    expect((await succession(s.id)).status).toBe("cancelled");
  });

  it("deletes a family with nobody else in it, with its photos, only if the person agreed", async () => {
    const [u, t] = [await user("Hal"), await tree()];
    await join(t.id, u.id, "owner");
    await db.insert(media).values({ treeId: t.id, storageKey: `${t.id}/a.jpg`, thumbKey: `${t.id}/a.webp`, mimeType: "image/jpeg" });
    expect((await deleteAccount(u.id, "Hal", [])).error).toContain("changed");
    expect(await deleteAccount(u.id, "Hal", [t.id])).toEqual({});
    expect(await db.select().from(trees).where(eq(trees.id, t.id))).toHaveLength(0);
    expect(await db.select().from(users).where(eq(users.id, u.id))).toHaveLength(0);
    await runDaily();
    expect(removed).toEqual(expect.arrayContaining([`${t.id}/a.jpg`, `${t.id}/a.webp`]));
  });

  it("never offers an empty unclaimed tree, only one with people", async () => {
    const [empty, full] = [await tree(), await tree()];
    await db.insert(people).values({ treeId: full.id, givenName: "Old", surname: "Hart" });
    const ids = (await orphanedTrees()).map((t) => t.id);
    expect(ids).toContain(full.id);
    expect(ids).not.toContain(empty.id);
  });

  it("deletes a family only when it holds nothing and nobody else", async () => {
    const [u, other, t] = [await user("Ivy"), await user("Jon"), await tree()];
    const exists = async () => (await db.select().from(trees).where(eq(trees.id, t.id))).length === 1;
    await db.insert(treeMembers).values({ treeId: t.id, userId: u.id, role: "owner" });
    expect((await myFamilies(u.id))[0]).toMatchObject({ people: 0, canDelete: true });
    expect(await removeEmptyFamily(other.id, t.id)).toBe(false);
    await db.insert(treeMembers).values({ treeId: t.id, userId: other.id, role: "editor", status: "pending" });
    expect((await myFamilies(other.id))[0].people).toBeNull();
    expect(await removeEmptyFamily(u.id, t.id)).toBe(false);
    await db.delete(treeMembers).where(eq(treeMembers.userId, other.id));
    const [p] = await db.insert(people).values({ treeId: t.id, givenName: "A", surname: "B" }).returning();
    expect(await removeEmptyFamily(u.id, t.id)).toBe(false);
    expect((await myFamilies(u.id))[0].canDelete).toBe(false);
    expect(await exists()).toBe(true);
    await db.delete(people).where(eq(people.id, p.id));
    expect(await removeEmptyFamily(u.id, t.id)).toBe(true);
    expect(await exists()).toBe(false);
  });

  it("stops family emails to someone who was removed", async () => {
    const { ben, t } = await handover(inDays(5));
    await db.insert(notifications).values({ userId: ben.id, treeId: t.id, text: "family news", emailPending: true });
    await db.transaction((tx) => releaseLeadership(tx, t.id, ben.id, "Ben"));
    await deliverWaiting();
    expect(mailTo(ben)).toHaveLength(0);
  });
});
