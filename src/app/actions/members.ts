"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import type { UserRole } from "@/db/schema";
import { requireUser } from "@/server/auth";
import { membership } from "@/server/members";
import { releaseLeadership } from "@/server/account-deletion";
import { emailEnabled } from "@/server/email";
import { notify } from "@/server/notices";
import { newLinkToken } from "@/server/passwords";

const { users, accountTokens, treeMembers } = schema;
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
  await db
    .insert(accountTokens)
    .values({ tokenHash: hash, kind: "invite", role, note, treeId: me.treeId, createdBy: me.id, expiresAt: days(INVITE_DAYS) });
  revalidatePath("/settings");
  return { path: `/signup?invite=${token}`, label: `Invite link${note ? ` for ${note}` : ""} (${role}, works once, for ${INVITE_DAYS} days)` };
}

export async function revokeInvite(id: string) {
  const me = await requireUser("owner");
  await db.delete(accountTokens).where(and(eq(accountTokens.id, id), eq(accountTokens.treeId, me.treeId)));
  revalidatePath("/settings");
}

async function otherOwners(treeId: string, userId: string) {
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(treeMembers)
    .where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.role, "owner"), eq(treeMembers.status, "active"), ne(treeMembers.userId, userId)));
  return n;
}

export async function changeRole(userId: string, fd: FormData) {
  const me = await requireUser("owner");
  const role = String(fd.get("role") ?? "") as UserRole;
  if (!ROLES.includes(role)) return;
  if (role !== "owner" && (await otherOwners(me.treeId, userId)) === 0) return; // keep at least one owner
  await db.update(treeMembers).set({ role }).where(and(eq(treeMembers.treeId, me.treeId), eq(treeMembers.userId, userId)));
  revalidatePath("/", "layout");
}

/** Takes someone out of this family. Their account stays (they may belong to other families). */
export async function removeMember(userId: string) {
  const me = await requireUser("owner");
  const m = await membership(me.treeId, userId);
  if (!m) return;
  if (m.role === "owner" && (await otherOwners(me.treeId, userId)) === 0) return;
  const [u] = await db.select({ name: users.name }).from(users).where(eq(users.id, userId));
  const notices = await db.transaction(async (tx) => {
    await tx.delete(treeMembers).where(and(eq(treeMembers.treeId, me.treeId), eq(treeMembers.userId, userId)));
    return releaseLeadership(tx, me.treeId, userId, u?.name ?? "Someone");
  });
  for (const n of notices) await notify(...n);
  revalidatePath("/settings");
}

/**
 * For when there is no email service, or the member never confirmed their address: an owner makes a one-time link
 * and sends it to the person themselves. Anyone with a confirmed address resets their own password by email.
 * Only for members who belong to no other family, so one family's owner can't take over an account another family relies on.
 */
export async function createResetLink(userId: string): Promise<LinkResult> {
  const me = await requireUser("owner");
  const m = await membership(me.treeId, userId);
  if (!m || m.status !== "active") return { error: "That person isn’t in this family." };
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(treeMembers).where(eq(treeMembers.userId, userId));
  if (n > 1) return { error: "This person belongs to more than one family, so they need to reset their password another way." };
  const [u] = await db.select({ name: users.name, emailVerifiedAt: users.emailVerifiedAt }).from(users).where(eq(users.id, userId));
  if (!u) return { error: "That account no longer exists." };
  if (emailEnabled() && u.emailVerifiedAt) return { error: "They can reset it themselves with “Forgot your password?” on the sign-in page." };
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
