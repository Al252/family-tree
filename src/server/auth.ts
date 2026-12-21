import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { User, UserRole } from "@/db/schema";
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
  viewer: "Can look but not change anything",
};

export function hasRole(user: Pick<User, "role"> | null | undefined, min: UserRole) {
  return !!user && RANK[user.role] >= RANK[min];
}

export type SessionUser = Pick<User, "id" | "email" | "name" | "role" | "sessionVersion" | "personId">;

/** The signed-in user, or null. Checked against the database once per request. */
export const currentUser = cache(async (): Promise<SessionUser | null> => {
  const store = await cookies();
  // The expiry check reads the clock, which must happen at request time, not in a prefetch.
  await connection();
  const claims = await verifySessionToken(store.get(SESSION_COOKIE)?.value);
  if (!claims) return null;
  const [user] = await db
    .select({ id: schema.users.id, email: schema.users.email, name: schema.users.name, role: schema.users.role, sessionVersion: schema.users.sessionVersion, personId: schema.users.personId })
    .from(schema.users)
    .where(eq(schema.users.id, claims.userId));
  if (!user || user.sessionVersion !== claims.version) return null;
  return user;
});

/**
 * Every server action and data route calls this: actions can be invoked by direct POST,
 * so the proxy alone is not enough. Editing needs "editor" (the default); managing people's access needs "owner".
 */
export async function requireUser(min: UserRole = "editor") {
  const user = await currentUser();
  if (!user) throw new Error("Not signed in");
  if (!hasRole(user, min)) throw new Error(min === "owner" ? "Only an owner can do that." : "You have view-only access.");
  return user;
}

/** For pages: send signed-out visitors to the sign-in page. */
export async function requirePageUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export async function countUsers() {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(schema.users);
  return n;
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
