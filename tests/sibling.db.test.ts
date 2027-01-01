import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

/** Adding a sibling, with and without known parents. Uses a real, migrated database: TEST_DATABASE_URL=postgres://… npm test. */
const url = process.env.TEST_DATABASE_URL;

vi.mock("server-only", () => ({}));

describe.skipIf(!url)("adding a sibling", async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  const { db, pool, schema } = await import("@/db");
  const { linkSibling } = await import("@/server/relations");
  const { trees, people, families, familyChildren } = schema;

  const setup = async (...names: string[]) => {
    const [t] = await db.insert(trees).values({ name: "Moss family", surname: "Moss" }).returning();
    const rows = await db.insert(people).values(names.map((givenName) => ({ treeId: t.id, givenName, surname: "Moss" }))).returning();
    return { treeId: t.id, ids: rows.map((r) => r.id) };
  };
  const family = async (treeId: string, parent: string | null, ...kids: string[]) => {
    const [f] = await db.insert(families).values({ treeId, partner1Id: parent }).returning();
    await db.insert(familyChildren).values(kids.map((childId) => ({ familyId: f.id, childId })));
    return f.id;
  };
  /** Each family of the tree: its parent, and its children. */
  const shape = async (treeId: string) => {
    const fams = await db.select().from(families).where(eq(families.treeId, treeId));
    return Promise.all(
      fams.map(async (f) => ({
        parent: f.partner1Id,
        kids: (await db.select().from(familyChildren).where(eq(familyChildren.familyId, f.id))).map((c) => c.childId).sort(),
      })),
    );
  };

  afterAll(async () => {
    await pool.end();
  });

  it("keeps the two together when neither has parents, and is safe to repeat", async () => {
    const { treeId, ids: [a, b] } = await setup("Ann", "Bob");
    await linkSibling(db, treeId, a, b);
    await linkSibling(db, treeId, b, a);
    expect(await shape(treeId)).toEqual([{ parent: null, kids: [a, b].sort() }]);
  });

  it("shares the parents of whichever of them has some", async () => {
    const { treeId, ids: [mum, a, b, c] } = await setup("Mum", "Ann", "Bob", "Cat");
    await family(treeId, mum, b);
    await linkSibling(db, treeId, a, b);
    await linkSibling(db, treeId, a, c);
    expect(await shape(treeId)).toEqual([{ parent: mum, kids: [a, b, c].sort() }]);
  });

  it("brings along siblings they already had", async () => {
    const { treeId, ids: [mum, a, b, c] } = await setup("Mum", "Ann", "Bob", "Cat");
    await family(treeId, null, a, c);
    await family(treeId, mum, b);
    await linkSibling(db, treeId, a, b);
    expect(await shape(treeId)).toEqual([{ parent: mum, kids: [a, b, c].sort() }]);
  });
});
