import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

/** "This is me" always waits for a family head or owner. Uses a real, migrated database: TEST_DATABASE_URL=postgres://… npm test. */
const url = process.env.TEST_DATABASE_URL;

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {}, connection: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

describe.skipIf(!url)("linking an account to a person", async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  const { db, pool, schema } = await import("@/db");
  const { requestLink, requestsAwaiting, decideChange } = await import("@/server/governance");
  const { users, trees, treeMembers, people, families, familyChildren, branches, changeRequests } = schema;
  type Role = "owner" | "editor" | "viewer";

  const tree = async () => (await db.insert(trees).values({ name: "Moss family", surname: "Moss" }).returning())[0];
  const person = async (treeId: string, givenName: string) => (await db.insert(people).values({ treeId, givenName, surname: "Moss" }).returning())[0];
  const member = async (treeId: string, name: string, role: Role, personId: string | null = null) => {
    const [u] = await db.insert(users).values({ name, email: `${randomUUID()}@example.com`, passwordHash: "x" }).returning();
    await db.insert(treeMembers).values({ treeId, userId: u.id, role, personId });
    return { id: u.id, email: u.email, name, sessionVersion: 1, treeId, role, personId, emailVerified: true };
  };
  const linkedTo = async (userId: string) => (await db.select().from(treeMembers).where(eq(treeMembers.userId, userId)))[0].personId;
  const pending = (userId: string) =>
    db.select().from(changeRequests).where(and(eq(changeRequests.requestedBy, userId), eq(changeRequests.status, "pending")));

  afterAll(async () => {
    await pool.end();
  });

  it("waits for the family heads when the person is in no branch, and an owner links at once", async () => {
    const t = await tree();
    const [ida, joe] = [await person(t.id, "Ida"), await person(t.id, "Joe")];
    const owner = await member(t.id, "Olive", "owner");
    const viewer = await member(t.id, "Vic", "viewer");

    expect((await requestLink(viewer, t.id, joe.id, "Joe Moss")).queued).toBe(true);
    expect(await linkedTo(viewer.id)).toBeNull();
    const [req] = await pending(viewer.id);
    expect(req.branchId).toBeNull();
    expect((await requestsAwaiting(owner, t.id)).map((r) => r.cr.id)).toEqual([req.id]);
    expect(await requestsAwaiting(viewer, t.id)).toEqual([]);
    await decideChange(owner, t.id, req, true);
    expect(await linkedTo(viewer.id)).toBe(joe.id);

    expect((await requestLink(owner, t.id, ida.id, "Ida Moss")).queued).toBe(false);
    expect(await linkedTo(owner.id)).toBe(ida.id);
  });

  it("waits for the branch head inside a led branch, and the head links themselves at once", async () => {
    const t = await tree();
    const [root, kid, other] = [await person(t.id, "Ray"), await person(t.id, "Kit"), await person(t.id, "Zed")];
    const [fam] = await db.insert(families).values({ treeId: t.id, partner1Id: root.id }).returning();
    await db.insert(familyChildren).values({ familyId: fam.id, childId: kid.id });
    const head = await member(t.id, "Hal", "editor");
    const ed = await member(t.id, "Eli", "editor");
    const outsider = await member(t.id, "Ola", "editor");
    const [b] = await db.insert(branches).values({ treeId: t.id, rootPersonId: root.id, headUserId: head.id }).returning();

    expect((await requestLink(head, t.id, root.id, "Ray Moss")).queued).toBe(false);
    expect((await requestLink(ed, t.id, kid.id, "Kit Moss")).queued).toBe(true);
    const [req] = await pending(ed.id);
    expect(req.branchId).toBe(b.id);
    await expect(decideChange(outsider, t.id, req, true)).rejects.toThrow();
    await decideChange(head, t.id, req, false);
    expect(await linkedTo(ed.id)).toBeNull();

    // Outside the branch, the head of a top-level branch is a family head, so they decide it too.
    await requestLink(outsider, t.id, other.id, "Zed Moss");
    const [req2] = await pending(outsider.id);
    expect(req2.branchId).toBeNull();
    expect((await requestsAwaiting(head, t.id)).map((r) => r.cr.id)).toContain(req2.id);
  });

  it("keeps only the latest pick, and requests stay inside their family", async () => {
    const [t, t2] = [await tree(), await tree()];
    const [a, c] = [await person(t.id, "Amy"), await person(t.id, "Cal")];
    const ed = await member(t.id, "Eve", "editor");
    const otherOwner = await member(t2.id, "Oz", "owner");
    await requestLink(ed, t.id, a.id, "Amy Moss");
    await requestLink(ed, t.id, c.id, "Cal Moss");
    const waiting = await pending(ed.id);
    expect(waiting.map((r) => r.personId)).toEqual([c.id]);
    expect(await requestsAwaiting(otherOwner, t2.id)).toEqual([]);
    await expect(decideChange(otherOwner, t2.id, waiting[0], true)).rejects.toThrow();
  });
});
