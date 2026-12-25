import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

/** The "About" text follows the usual approval rules. Uses a real, migrated database: TEST_DATABASE_URL=postgres://… npm test. */
const url = process.env.TEST_DATABASE_URL;

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {}, connection: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

describe.skipIf(!url)("writing about someone", async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  const { db, pool, schema } = await import("@/db");
  const { gateChange, applyChange, decideChange } = await import("@/server/governance");
  const { users, trees, treeMembers, people, branches, changeRequests } = schema;

  const person = async (treeId: string, givenName: string) => (await db.insert(people).values({ treeId, givenName, surname: "Moss" }).returning())[0];
  const member = async (treeId: string, name: string, personId: string | null = null) => {
    const [u] = await db.insert(users).values({ name, email: `${randomUUID()}@example.com`, passwordHash: "x" }).returning();
    await db.insert(treeMembers).values({ treeId, userId: u.id, role: "editor", personId });
    return { id: u.id, email: u.email, name, sessionVersion: 1, treeId, role: "editor" as const, personId, emailVerified: true };
  };
  const row = async (id: string) => (await db.select().from(people).where(eq(people.id, id)))[0];

  afterAll(async () => {
    await pool.end();
  });

  it("saves at once for the person themselves, and asks the branch head for anyone else", async () => {
    const [t] = await db.insert(trees).values({ name: "Moss family", surname: "Moss" }).returning();
    const ray = await person(t.id, "Ray");
    const head = await member(t.id, "Hal");
    const self = await member(t.id, "Ray", ray.id);
    const other = await member(t.id, "Eli");
    await db.insert(branches).values({ treeId: t.id, rootPersonId: ray.id, headUserId: head.id });
    const write = (user: typeof self, about: string) =>
      gateChange(user, t.id, { kind: "updateAbout", personId: ray.id, payload: { personId: ray.id, about }, summary: "change it", selfEdit: true });

    expect((await write(self, "I keep bees.")).queued).toBe(false);
    expect((await row(ray.id)).about).toBe("I keep bees.");

    expect((await write(other, "He keeps wasps.")).queued).toBe(true);
    expect((await row(ray.id)).about).toBe("I keep bees.");
    const [cr] = await db.select().from(changeRequests).where(eq(changeRequests.requestedBy, other.id));
    await decideChange(head, t.id, cr, true);
    expect((await row(ray.id)).about).toBe("He keeps wasps.");

    // Editing the other details leaves it alone.
    await applyChange(t.id, "updatePerson", { personId: ray.id, fields: { givenName: "Raymond", surname: "Moss" } });
    expect(await row(ray.id)).toMatchObject({ givenName: "Raymond", about: "He keeps wasps." });

    await write(self, "");
    expect((await row(ray.id)).about).toBeNull();
  });
});
