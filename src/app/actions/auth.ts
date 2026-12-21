"use server";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { checkFamilyPassword, familyPasswordSet } from "@/lib/session";
import { endSession, requireUser, startSession } from "@/server/auth";
import { dummyHash, hashPassword, hashToken, passwordProblem, verifyPassword } from "@/server/passwords";

const { users, accountTokens } = schema;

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
 * Create an account. Three ways in:
 * - nobody has an account yet: this person becomes the owner (needs the family password if APP_PASSWORD is set);
 * - an invite link from an owner, which sets the role;
 * - the family password, while APP_PASSWORD is set, which makes an editor (everyone with it could edit before).
 */
export async function signup(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const name = str(fd, "name");
  const email = normalizeEmail(str(fd, "email"));
  const password = String(fd.get("password") ?? "");
  const inviteToken = str(fd, "invite");
  const familyPassword = String(fd.get("familyPassword") ?? "");

  const fields = { name, email };
  if (!name) return { error: "Enter your name.", fields };
  if (name.length > 100) return { error: "That name is too long.", fields };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address.", fields };
  const weak = passwordProblem(password);
  if (weak) return { error: weak, fields };

  const invite = await findInvite(inviteToken);
  if (inviteToken && !invite) return { error: "This invite link has expired or was already used. Ask for a new one.", fields };
  const familyOk = !invite && familyPasswordSet() && (await checkFamilyPassword(familyPassword));

  const passwordHash = await hashPassword(password);
  let created: typeof users.$inferSelect;
  try {
    created = await db.transaction(async (tx) => {
      // Serialise sign-ups so two people can't both become the first owner.
      await tx.execute(sql`lock table ${users} in share row exclusive mode`);
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(users);
      let role: "owner" | "editor" | "viewer";
      if (n === 0) {
        if (familyPasswordSet() && !familyOk) throw new Error("Enter the family password to set up the first account.");
        role = "owner";
      } else if (invite) {
        role = invite.role ?? "viewer";
      } else if (familyOk) {
        role = "editor";
      } else {
        throw new Error(
          familyPasswordSet() ? "That family password is not right." : "You need an invite link from the tree’s owner to join.",
        );
      }
      const [exists] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));
      if (exists) throw new Error("There is already an account with that email. Sign in instead.");
      const [row] = await tx.insert(users).values({ name, email, passwordHash, role }).returning();
      if (invite) {
        const used = await tx
          .update(accountTokens)
          .set({ usedAt: new Date() })
          .where(and(eq(accountTokens.id, invite.id), isNull(accountTokens.usedAt)))
          .returning({ id: accountTokens.id });
        if (!used.length) throw new Error("This invite link was just used. Ask for a new one.");
      }
      return row;
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not create the account.", fields };
  }
  await startSession(created);
  const next = safeNext(str(fd, "next"));
  // New members first find themselves on the tree.
  redirect(next === "/tree" ? "/me" : next);
}

export async function logout() {
  await endSession();
  redirect("/login");
}

/** Sign out on every device, including this one. */
export async function logoutEverywhere() {
  const user = await requireUser("viewer");
  await db
    .update(users)
    .set({ sessionVersion: sql`${users.sessionVersion} + 1` })
    .where(eq(users.id, user.id));
  await endSession();
  redirect("/login");
}

export async function updateProfile(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const user = await requireUser("viewer");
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
  const me = await requireUser("viewer");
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
