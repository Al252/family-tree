import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";

/** Someone puts themselves forward as head, and the branch approves. Uses a real, migrated database: TEST_DATABASE_URL=postgres://… npm test. */
const url = process.env.TEST_DATABASE_URL;

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ after: () => {}, connection: async () => {} }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ get: () => undefined }) }));

describe.skipIf(!url)("putting yourself forward as head", async () => {
  if (!url) return;
  process.env.DATABASE_URL = url;
  const { db, pool, schema } = await import("@/db");
  const { claimHeadship, answerClaim, respondToSuccession, settleDueSuccessions, WINDOW_DAYS } = await import("@/server/succession");
  const { users, trees, treeMembers, people, families, familyChildren, branches, successions, notifications } = schema;
  type Role = "owner" | "editor" | "viewer";

  /** A branch rooted at Ray with children; Cal (editor) is the only one who could lead, the rest are viewers. */
  async function setup(viewers: number, head?: boolean) {
    const [t] = await db.insert(trees).values({ name: "Moss family", surname: "Moss" }).returning();
    const person = async (givenName: string) => (await db.insert(people).values({ treeId: t.id, givenName, surname: "Moss" }).returning())[0];
    const member = async (name: string, role: Role, personId: string) => {
      const [u] = await db.insert(users).values({ name, email: `${randomUUID()}@example.com`, passwordHash: "x" }).returning();
      await db.insert(treeMembers).values({ treeId: t.id, userId: u.id, role, personId });
      return { id: u.id, email: u.email, name, sessionVersion: 1, treeId: t.id, role, personId, emailVerified: true };
    };
    const root = await person("Ray");
    const [fam] = await db.insert(families).values({ treeId: t.id, partner1Id: root.id }).returning();
    const kid = async (n: string) => {
      const p = await person(n);
      await db.insert(familyChildren).values({ familyId: fam.id, childId: p.id });
      return p;
    };
    const cal = await member("Cal", "editor", (await kid("Cal")).id);
    const vs = [];
    for (let i = 0; i < viewers; i++) vs.push(await member(`V${i}`, "viewer", (await kid(`V${i}`)).id));
    const hal = head ? await member("Hal", "editor", root.id) : null;
    const [b] = await db.insert(branches).values({ treeId: t.id, rootPersonId: root.id, headUserId: hal?.id ?? null }).returning();
    return { t, b, cal, vs, hal };
  }
  const headOf = async (id: string) => (await db.select().from(branches).where(eq(branches.id, id)))[0].headUserId;
  const latest = async (branchId: string) => (await db.select().from(successions).where(eq(successions.branchId, branchId)))[0];
  const expire = (id: string) => db.update(successions).set({ objectionEndsAt: new Date(Date.now() - 1000) }).where(eq(successions.id, id));

  afterAll(async () => {
    await pool.end();
  });

  it("asks the branch, and a majority approving makes them head", async () => {
    const { t, b, cal, vs } = await setup(3);
    await claimHeadship(cal, t.id, b.id);
    const s = await latest(b.id);
    expect(s.status).toBe("awaiting_heads");
    expect(s.objectionEndsAt!.getTime() - Date.now()).toBeGreaterThan((WINDOW_DAYS - 0.1) * 86400000);
    expect(await headOf(b.id)).toBeNull();
    const told = await db.select().from(notifications).where(eq(notifications.userId, vs[0].id));
    expect(told.some((n) => n.text.includes("put themselves forward"))).toBe(true);
    await answerClaim(vs[0], t.id, s.id, true);
    expect(await headOf(b.id)).toBeNull();
    await answerClaim(vs[1], t.id, s.id, true);
    expect(await headOf(b.id)).toBe(cal.id);
  });

  it("a majority rejecting ends it, and the claimant can't answer for themselves", async () => {
    const { t, b, cal, vs } = await setup(3);
    await claimHeadship(cal, t.id, b.id);
    const s = await latest(b.id);
    await expect(answerClaim(cal, t.id, s.id, true)).rejects.toThrow();
    await answerClaim(vs[0], t.id, s.id, false);
    await answerClaim(vs[1], t.id, s.id, true);
    await answerClaim(vs[1], t.id, s.id, false); // changed their mind
    expect((await latest(b.id)).status).toBe("rejected");
    expect(await headOf(b.id)).toBeNull();
  });

  it("stands if nobody answers in time, and on a tie", async () => {
    const silent = await setup(2);
    await claimHeadship(silent.cal, silent.t.id, silent.b.id);
    await expire((await latest(silent.b.id)).id);
    await settleDueSuccessions(silent.t.id);
    expect(await headOf(silent.b.id)).toBe(silent.cal.id);

    const tie = await setup(2);
    await claimHeadship(tie.cal, tie.t.id, tie.b.id);
    const s = await latest(tie.b.id);
    await answerClaim(tie.vs[0], tie.t.id, s.id, true);
    await answerClaim(tie.vs[1], tie.t.id, s.id, false);
    expect(await headOf(tie.b.id)).toBeNull();
    await expire(s.id);
    await settleDueSuccessions(tie.t.id);
    expect(await headOf(tie.b.id)).toBe(tie.cal.id);
  });

  it("with a current head, members approving still waits for the head's deadline, and the head can still reject", async () => {
    const { t, b, cal, vs, hal } = await setup(1, true);
    await claimHeadship(cal, t.id, b.id);
    const s = await latest(b.id);
    await answerClaim(vs[0], t.id, s.id, true);
    expect(await headOf(b.id)).toBe(hal!.id);
    await respondToSuccession(hal!, t.id, s.id, false);
    expect((await latest(b.id)).status).toBe("rejected");
    expect(await headOf(b.id)).toBe(hal!.id);
  });

  it("takes effect at once with nobody else in the branch to ask", async () => {
    const { t, b, cal } = await setup(0);
    await claimHeadship(cal, t.id, b.id);
    expect(await headOf(b.id)).toBe(cal.id);
  });
});
