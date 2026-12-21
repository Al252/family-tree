"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import type { UserRole } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { newLinkToken } from "@/server/passwords";

const { users, accountTokens } = schema;
const ROLES: UserRole[] = ["owner", "editor", "viewer"];
const INVITE_DAYS = 7;
const RESET_HOURS = 48;

export interface LinkResult {
  error?: string;
  /** Path (with the one-time token) to share; the page adds the site's address. */
  path?: string;
  label?: string;
}

const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

export async function createInvite(_prev: LinkResult, fd: FormData): Promise<LinkResult> {
  const me = await requireUser("owner");
  const role = String(fd.get("role") ?? "") as UserRole;
  if (!ROLES.includes(role)) return { error: "Pick a role." };
  const note = String(fd.get("note") ?? "").trim().slice(0, 100) || null;
  const { token, hash } = newLinkToken();
  await db.insert(accountTokens).values({ tokenHash: hash, kind: "invite", role, note, createdBy: me.id, expiresAt: days(INVITE_DAYS) });
  revalidatePath("/settings");
  return { path: `/signup?invite=${token}`, label: `Invite link${note ? ` for ${note}` : ""} (${role}, works once, for ${INVITE_DAYS} days)` };
}

export async function revokeInvite(id: string) {
  await requireUser("owner");
  await db.delete(accountTokens).where(eq(accountTokens.id, id));
  revalidatePath("/settings");
}

async function otherOwners(userId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, "owner"), ne(users.id, userId)));
  return n;
}

export async function changeRole(userId: string, fd: FormData) {
  const me = await requireUser("owner");
  const role = String(fd.get("role") ?? "") as UserRole;
  if (!ROLES.includes(role)) return;
  if (role !== "owner" && (await otherOwners(userId)) === 0) return; // keep at least one owner
  await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, userId));
  revalidatePath("/settings");
  if (userId === me.id) revalidatePath("/", "layout");
}

export async function removeMember(userId: string) {
  await requireUser("owner");
  if ((await otherOwners(userId)) === 0) {
    const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
    if (u?.role === "owner") return;
  }
  await db.delete(users).where(eq(users.id, userId));
  revalidatePath("/settings");
}

/** There is no email service, so an owner makes a one-time link and sends it to the person themselves. */
export async function createResetLink(userId: string): Promise<LinkResult> {
  const me = await requireUser("owner");
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  if (!u) return { error: "That account no longer exists." };
  const { token, hash } = newLinkToken();
  await db.delete(accountTokens).where(and(eq(accountTokens.userId, userId), eq(accountTokens.kind, "reset")));
  await db.insert(accountTokens).values({
    tokenHash: hash,
    kind: "reset",
    userId,
    createdBy: me.id,
    expiresAt: new Date(Date.now() + RESET_HOURS * 60 * 60 * 1000),
  });
  return { path: `/reset/${token}`, label: `Password reset link for ${u.name} (works once, for ${RESET_HOURS} hours)` };
}
