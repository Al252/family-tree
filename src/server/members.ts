import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const { users, treeMembers } = schema;

/** Active members of a family, with their account details. */
export async function familyAccounts(treeId: string) {
  return db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      emailVerifiedAt: users.emailVerifiedAt,
      lastSignInAt: users.lastSignInAt,
      role: treeMembers.role,
      personId: treeMembers.personId,
      createdAt: treeMembers.createdAt,
    })
    .from(treeMembers)
    .innerJoin(users, eq(users.id, treeMembers.userId))
    .where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.status, "active")))
    .orderBy(asc(treeMembers.createdAt));
}

export async function membership(treeId: string, userId: string) {
  const [m] = await db.select().from(treeMembers).where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.userId, userId)));
  return m ?? null;
}

/**
 * Families nobody belongs to: only the pre-accounts tree can end up like this, if no account existed when accounts arrived.
 * Empty ones are left out. The old site could create its tree twice, when two pages first loaded at the same moment,
 * and claiming the empty copy looks as if everyone in the family has been lost.
 */
export async function orphanedTrees() {
  return db
    .select()
    .from(schema.trees)
    .where(sql`not exists (select 1 from ${treeMembers} tm where tm.tree_id = ${schema.trees.id} and tm.status = 'active')
      and exists (select 1 from ${schema.people} p where p.tree_id = ${schema.trees.id})`)
    .orderBy(asc(schema.trees.createdAt));
}

/**
 * Whoever runs this site: an owner of its first family. They see how photo storage and email are doing;
 * owners of other families have no use for that.
 */
export async function isSiteOwner(userId: string) {
  const [first] = await db.select({ id: schema.trees.id }).from(schema.trees).orderBy(asc(schema.trees.createdAt)).limit(1);
  const m = first && (await membership(first.id, userId));
  return !!m && m.status === "active" && m.role === "owner";
}

/** Every family someone belongs to or has asked to join, with enough to tell apart two that share a name. */
export async function myFamilies(userId: string) {
  const { trees, people } = schema;
  const rows = await db
    .select({
      tree: trees,
      status: treeMembers.status,
      role: treeMembers.role,
      people: sql<number>`(select count(*)::int from ${people} p where p.tree_id = ${trees.id})`,
      members: sql<number>`(select count(*)::int from ${treeMembers} m where m.tree_id = ${trees.id})`,
      photos: sql<number>`(select count(*)::int from ${schema.media} f where f.tree_id = ${trees.id})`,
    })
    .from(treeMembers)
    .innerJoin(trees, eq(trees.id, treeMembers.treeId))
    .where(eq(treeMembers.userId, userId))
    .orderBy(asc(trees.createdAt));
  return rows.map(({ people: n, members, photos, ...r }) => ({
    ...r,
    // Until they're approved, how big the tree is stays private.
    people: r.status === "active" ? n : null,
    canDelete: r.status === "active" && r.role === "owner" && n === 0 && photos === 0 && members === 1,
  }));
}
