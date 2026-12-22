"use server";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { endSession, requireAccount, startSession } from "@/server/auth";
import { dummyHash, hashPassword, hashToken, passwordProblem, verifyPassword } from "@/server/passwords";

const { users, accountTokens, treeMembers } = schema;

export interface AuthState {
  error?: string;
  ok?: string;
  /** What was typed, so the form can refill it after an error (React resets forms after an action). */
  fields?: { name?: string; email?: string };
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};

/** Only same-site paths, never "//evil.example". */
function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/tree";
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function login(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const email = normalizeEmail(str(fd, "email"));
  const password = String(fd.get("password") ?? "");
  const [user] = await db.select().from(users).where(eq(users.email, email));
  // Always run one hash so an unknown email takes as long as a wrong password.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !ok) return { error: "That email and password don’t match an account.", fields: { email } };
  await startSession(user);
  redirect(safeNext(str(fd, "next")));
}

async function findInvite(token: string) {
  if (!token) return null;
  const [invite] = await db
    .select()
    .from(accountTokens)
    .where(
      and(
        eq(accountTokens.tokenHash, hashToken(token)),
        eq(accountTokens.kind, "invite"),
        isNull(accountTokens.usedAt),
        gt(accountTokens.expiresAt, new Date()),
      ),
    );
  return invite ?? null;
}

/**
 * Create an account. Anyone can sign up. With an invite link they join that family straight away;
 * otherwise they go on to find their family (by surname) or start a new one.
 */
export async function signup(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const name = str(fd, "name");
  const email = normalizeEmail(str(fd, "email"));
  const password = String(fd.get("password") ?? "");
  const inviteToken = str(fd, "invite");

  const fields = { name, email };
  if (!name) return { error: "Enter your name.", fields };
  if (name.length > 100) return { error: "That name is too long.", fields };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address.", fields };
  const weak = passwordProblem(password);
  if (weak) return { error: weak, fields };

  const invite = await findInvite(inviteToken);
  if (inviteToken && !invite) return { error: "This invite link has expired or was already used. Ask for a new one.", fields };

  const passwordHash = await hashPassword(password);
  let created: typeof users.$inferSelect;
  try {
    created = await db.transaction(async (tx) => {
      const [exists] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
      if (exists) throw new Error("There is already an account with that email. Sign in instead.");
      const [row] = await tx.insert(users).values({ name, email, passwordHash }).returning();
      if (invite) await useInvite(tx, invite, row.id);
      return row;
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not create the account.", fields };
  }
  await startSession(created);
  const next = safeNext(str(fd, "next"));
  // Invited members find themselves on the tree; everyone else finds or starts their family.
  redirect(invite ? (next === "/tree" ? "/me" : next) : "/join");
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function useInvite(tx: Tx, invite: NonNullable<Awaited<ReturnType<typeof findInvite>>>, userId: string) {
  if (!invite.treeId) throw new Error("This invite link is not for a family any more.");
  const used = await tx
    .update(accountTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(accountTokens.id, invite.id), isNull(accountTokens.usedAt)))
    .returning({ id: accountTokens.id });
  if (!used.length) throw new Error("This invite link was just used. Ask for a new one.");
  await tx
    .insert(treeMembers)
    .values({ treeId: invite.treeId, userId, role: invite.role ?? "viewer", status: "active" })
    .onConflictDoUpdate({ target: [treeMembers.treeId, treeMembers.userId], set: { status: "active", role: invite.role ?? "viewer" } });
  await tx.update(users).set({ currentTreeId: invite.treeId }).where(eq(users.id, userId));
}

/** A signed-in member opens an invite to another family. */
export async function acceptInvite(token: string): Promise<AuthState> {
  const me = await requireAccount();
  const invite = await findInvite(token);
  if (!invite) return { error: "This invite link has expired or was already used. Ask for a new one." };
  try {
    await db.transaction((tx) => useInvite(tx, invite, me.id));
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not join." };
  }
  revalidatePath("/", "layout");
  redirect("/me");
}

export async function logout() {
  await endSession();
  redirect("/login");
}

/** Sign out on every device, including this one. */
export async function logoutEverywhere() {
  const user = await requireAccount();
  await db
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, user.id));
  await endSession();
  redirect("/login");
}

export async function updateProfile(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const user = await requireAccount();
  const name = str(fd, "name");
  const email = normalizeEmail(str(fd, "email"));
  if (!name || name.length > 100) return { error: "Enter your name." };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken && taken.id !== user.id) return { error: "Another account already uses that email." };
  await db.update(users).set({ name, email, updatedAt: new Date() }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
  return { ok: "Saved." };
}

export async function changePassword(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const me = await requireAccount();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("password") ?? "");
  const [user] = await db.select().from(users).where(eq(users.id, me.id));
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Your current password is not right." };
  const weak = passwordProblem(next);
  if (weak) return { error: weak };
  const [updated] = await db
    .update(users)
    .set({ passwordHash: await hashPassword(next), sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() })
    .where(eq(users.id, me.id))
    .returning();
  // Other devices are signed out; this one gets a fresh session.
  await startSession(updated);
  return { ok: "Password changed. Other devices have been signed out." };
}

/** Set a new password from a reset link an owner made. */
export async function resetPassword(token: string, _prev: AuthState, fd: FormData): Promise<AuthState> {
  const password = String(fd.get("password") ?? "");
  const weak = passwordProblem(password);
  if (weak) return { error: weak };
  const passwordHash = await hashPassword(password);
  const updated = await db.transaction(async (tx) => {
    const [link] = await tx
      .update(accountTokens)
      .set({ usedAt: new Date() })
      .where(
        and(
          eq(accountTokens.tokenHash, hashToken(token)),
          eq(accountTokens.kind, "reset"),
          isNull(accountTokens.usedAt),
          gt(accountTokens.expiresAt, new Date()),
        ),
      )
      .returning();
    if (!link?.userId) return null;
    const [u] = await tx
      .update(users)
      .set({ passwordHash, sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() })
      .where(eq(users.id, link.userId))
      .returning();
    return u ?? null;
  });
  if (!updated) return { error: "This reset link has expired or was already used. Ask the owner for a new one." };
  await startSession(updated);
  redirect("/tree");
}
