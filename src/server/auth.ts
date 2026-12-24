import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User, UserRole } from "@/db/schema";
import { emailEnabled } from "@/server/email";
import { SESSION_COOKIE, createSessionToken, verifySessionToken } from "@/lib/session";

const RANK: Record<UserRole, number> = { viewer: 0, editor: 1, owner: 2 };

export const ROLE_LABELS: Record<UserRole, string> = {
  owner: "Owner",
  editor: "Editor",
  viewer: "Viewer",
};

export const ROLE_HINTS: Record<UserRole, string> = {
  owner: "Can edit the tree and manage who has access",
  editor: "Can add and edit people, photos and imports",
  viewer: "Can look, and write on the message board, but not change the tree",
};

export function hasRole(user: { role: UserRole | null } | null | undefined, min: UserRole) {
  return !!user?.role && RANK[user.role] >= RANK[min];
}

/**
 * The signed-in user and their place in the family they are looking at.
 * treeId, role and personId are null until they belong to a family (as an active member).
 */
export type SessionUser = Pick<User, "id" | "email" | "name" | "sessionVersion"> & {
  treeId: string | null;
  role: UserRole | null;
  personId: string | null;
  emailVerified: boolean;
};

/** New accounts confirm their email before looking for families, asking to join or starting one (if email is set up). */
export function mustConfirmEmail(user: Pick<SessionUser, "emailVerified">) {
  return emailEnabled() && !user.emailVerified;
}

export const CONFIRM_FIRST = "Confirm your email address first. Check your inbox for the link.";

/** The signed-in user, or null. Checked against the database once per request. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  // The expiry check reads the clock, which must happen at request time, not in a prefetch.
  await connection();
  const claims = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const { users, treeMembers } = schema;
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      sessionVersion: users.sessionVersion,
      emailVerifiedAt: users.emailVerifiedAt,
      currentTreeId: users.currentTreeId,
      memberTree: treeMembers.treeId,
      role: treeMembers.role,
      personId: treeMembers.personId,
    })
    .from(users)
    .leftJoin(treeMembers, and(eq(treeMembers.userId, users.id), eq(treeMembers.treeId, users.currentTreeId), eq(treeMembers.status, "active")))
    .where(eq(users.id, claims.userId));
  if (!row || row.sessionVersion !== claims.version) return null;
  let { memberTree, role, personId } = row;
  if (!memberTree) {
    // Not (or no longer) in their current family: fall back to one they belong to, with people in it if possible.
    const [other] = await db
      .select()
      .from(treeMembers)
      .where(and(eq(treeMembers.userId, row.id), eq(treeMembers.status, "active")))
      .orderBy(sql`exists (select 1 from people p where p.tree_id = ${treeMembers.treeId}) desc`, asc(treeMembers.createdAt))
      .limit(1);
    if (other) {
      ({ treeId: memberTree, role, personId } = other);
      await db.update(users).set({ currentTreeId: other.treeId }).where(eq(users.id, row.id));
    }
  }
  return { id: row.id, email: row.email, name: row.name, sessionVersion: row.sessionVersion, treeId: memberTree ?? null, role: role ?? null, personId: personId ?? null, emailVerified: !!row.emailVerifiedAt };
});

/**
 * Every server action and data route calls this: actions can be invoked by direct POST,
 * so the proxy alone is not enough. Editing needs "editor" (the default); managing people's access needs "owner".
 */
export async function requireUser(min: UserRole = "editor"): Promise<SessionUser & { treeId: string; role: UserRole }> {
  const user = await currentUser();
  if (!user) throw new Error("Not signed in");
  if (!user.treeId || !user.role) throw new Error("Join or start a family first.");
  if (!hasRole(user, min)) throw new Error(min === "owner" ? "Only an owner can do that." : "You have view-only access.");
  return user as SessionUser & { treeId: string; role: UserRole };
}

/** Signed in, with or without a family. */
export async function requireAccount() {
  const user = await currentUser();
  if (!user) throw new Error("Not signed in");
  return user;
}

/** For pages: send signed-out visitors to sign in, and people without a family to find or start one. */
export async function requirePageUser(): Promise<SessionUser & { treeId: string; role: UserRole }> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!user.treeId || !user.role) redirect("/join");
  return user as SessionUser & { treeId: string; role: UserRole };
}

/** For pages that work without a family (joining one, account settings). */
export async function requirePageAccount() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export async function startSession(user: Pick<User, "id" | "sessionVersion">) {
  const { token, expires } = await createSessionToken(user.id, user.sessionVersion);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires,
    path: "/",
  });
  await db.update(schema.users).set({ lastSignInAt: new Date() }).where(eq(schema.users.id, user.id));
}

export async function endSession() {
  (await cookies()).delete(SESSION_COOKIE);
}
