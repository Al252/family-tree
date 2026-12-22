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

/** Families nobody belongs to: only the pre-accounts tree can end up like this, if no account existed when accounts arrived. */
export async function orphanedTrees() {
  return db
    .select()
    .from(schema.trees)
    .where(sql`not exists (select 1 from ${treeMembers} tm where tm.tree_id = ${schema.trees.id} and tm.status = 'active')`)
    .orderBy(asc(schema.trees.createdAt));
}
