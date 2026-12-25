"use server";

import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { deleteAccount, deleteQueuedFiles } from "@/server/account-deletion";
import { findConfirmation, sendConfirmation, sendPasswordReset } from "@/server/account-links";
import { endSession, mustConfirmEmail, requireAccount, startSession } from "@/server/auth";
import { emailEnabled, sendEmail, trySendEmail } from "@/server/email";
import { allow, clearLimit, clientIp, looksAutomated } from "@/server/limits";
import { afterResponse, openNotice } from "@/server/notices";
import { isSiteOwner } from "@/server/members";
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

const EMAIL_RE = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;
const TOO_MANY = "Too many tries. Wait a while and try again.";

/** Names appear in emails to other people, so they can't carry links. */
function nameProblem(name: string) {
  if (!name) return "Enter your name.";
  if (name.length > 100) return "That name is too long.";
  if (/[<>@/\\]|\bwww\./i.test(name)) return "Enter just your name, without links or symbols.";
  return null;
}

export async function login(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const email = normalizeEmail(str(fd, "email"));
  const password = String(fd.get("password") ?? "");
  const ip = await clientIp();
  const account = `${email} ${ip}`;
  if (!(await allow("loginIp", ip)) || !(await allow("loginAccount", account))) return { error: TOO_MANY, fields: { email } };
  const [user] = await db.select().from(users).where(eq(users.email, email));
  // Always run one hash so an unknown email takes as long as a wrong password.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await dummyHash()));
  if (!user || !ok) return { error: "That email and password don’t match an account.", fields: { email } };
  await clearLimit("loginAccount", account);
  await startSession(user);
  const next = safeNext(str(fd, "next"));
  // An action can't redirect through another route's redirect, so work out where the notice leads here.
  const notice = next.match(/^\/notice\/([^/?#]+)$/);
  redirect(notice ? await openNotice(user.id, notice[1]) : next);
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
  if (looksAutomated(fd)) return { error: "Could not create the account. Reload the page and try again.", fields };
  const badName = nameProblem(name);
  if (badName) return { error: badName, fields };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address.", fields };
  const weak = passwordProblem(password, String(fd.get("confirm") ?? ""));
  if (weak) return { error: weak, fields };

  if (!(await allow("signupIp", await clientIp()))) return { error: TOO_MANY, fields };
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
  if (emailEnabled()) afterResponse(() => sendConfirmation(created.id, created.email));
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
  const badName = nameProblem(name);
  if (badName) return { error: badName };
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken && taken.id !== user.id) return { error: "Another account already uses that email." };
  await db.update(users).set({ name, updatedAt: new Date() }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
  if (email === user.email) return { ok: "Saved." };
  return changeEmail(user, email);
}

/** A confirmed address stays in use until the new one is confirmed. An unconfirmed one (a typo, say) is replaced at once. */
async function changeEmail(user: Awaited<ReturnType<typeof requireAccount>>, email: string): Promise<AuthState> {
  const swap = () =>
    db.transaction(async (tx) => {
      // Reset links sent to the old address stop working.
      await tx.delete(accountTokens).where(and(eq(accountTokens.userId, user.id), eq(accountTokens.kind, "reset")));
      await tx.update(users).set({ email, emailVerifiedAt: null, updatedAt: new Date() }).where(eq(users.id, user.id));
    });
  if (!emailEnabled()) {
    await swap();
    revalidatePath("/", "layout");
    return { ok: "Saved." };
  }
  if (!(await allow("confirmUser", user.id))) return { error: "You’ve asked for several emails already. Try again in an hour." };
  if (!user.emailVerified) await swap();
  try {
    await sendConfirmation(user.id, email);
  } catch (e) {
    console.error("Confirmation email failed:", e instanceof Error ? e.message : e);
    return { error: `We couldn’t send an email to ${email}. Check the address and try again.` };
  }
  revalidatePath("/", "layout");
  return { ok: `Saved. Open the link we sent to ${email} to confirm it.${user.emailVerified ? " Until then, your old address stays in use." : ""}` };
}

/** Fix a mistyped address, from the "confirm your email" panel. */
export async function correctEmail(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const user = await requireAccount();
  const email = normalizeEmail(str(fd, "email"));
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  if (user.emailVerified || email === user.email) return resendConfirmation();
  const [taken] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (taken) return { error: "Another account already uses that email." };
  return changeEmail(user, email);
}

export async function resendConfirmation(): Promise<AuthState> {
  const user = await requireAccount();
  if (!mustConfirmEmail(user)) {
    revalidatePath("/", "layout");
    return { ok: "Your email address is confirmed." };
  }
  if (!(await allow("confirmUser", user.id))) return { error: "We’ve sent several already. Check your spam folder, or try again in an hour." };
  try {
    await sendConfirmation(user.id, user.email);
  } catch (e) {
    console.error("Confirmation email failed:", e instanceof Error ? e.message : e);
    return { error: "We couldn’t send the email just now. Try again in a few minutes." };
  }
  return { ok: `Sent to ${user.email}.` };
}

/** From the emailed link. A button rather than the link itself, so mail scanners that open links don't use it up. */
export async function confirmEmail(token: string): Promise<AuthState> {
  const link = await findConfirmation(token);
  if (!link) return { error: "This link has expired or was already used. Sign in to get a new one." };
  const result = await db.transaction(async (tx) => {
    const [used] = await tx
      .update(accountTokens)
      .set({ usedAt: new Date() })
      .where(and(eq(accountTokens.id, link.id), isNull(accountTokens.usedAt)))
      .returning({ id: accountTokens.id });
    if (!used) return null;
    const [before] = await tx.select().from(users).where(eq(users.id, link.userId)).for("update");
    const [taken] = await tx.select({ id: users.id }).from(users).where(eq(users.email, link.email));
    if (!before || (taken && taken.id !== before.id)) return null;
    await tx.update(users).set({ email: link.email, emailVerifiedAt: new Date(), updatedAt: new Date() }).where(eq(users.id, before.id));
    if (before.email !== link.email) await tx.delete(accountTokens).where(and(eq(accountTokens.userId, before.id), eq(accountTokens.kind, "reset")));
    return { old: before.email };
  });
  if (!result) return { error: "This link can’t be used any more. Sign in to get a new one." };
  if (result.old !== link.email) {
    afterResponse(() =>
      trySendEmail({
        to: result.old,
        subject: "Your email address was changed",
        paragraphs: ["The email address on your Heritage account was changed, so this address no longer works for signing in."],
        footer: "If this wasn’t you, reply to this email straight away.",
      }),
    );
  }
  revalidatePath("/", "layout");
  redirect("/confirm/done");
}

/** "Forgot your password?" Always answers the same, so it doesn't reveal who has an account. */
export async function requestReset(_prev: AuthState, fd: FormData): Promise<AuthState> {
  if (!emailEnabled()) return { error: "This site can’t send email yet. Ask your family’s owner for a reset link." };
  const email = normalizeEmail(str(fd, "email"));
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: "Enter a valid email address.", fields: { email } };
  if (!(await allow("resetIp", await clientIp()))) return { error: TOO_MANY, fields: { email } };
  // Over the limit for one address: say the same thing, but send nothing.
  if (await allow("resetEmail", email)) afterResponse(() => sendPasswordReset(email));
  return { ok: `If ${email} has an account, a link to choose a new password is on its way. It works for 1 hour. Check your spam folder too.` };
}

export async function setEmailNotices(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const user = await requireAccount();
  await db.update(users).set({ emailNotices: fd.get("on") === "on" }).where(eq(users.id, user.id));
  revalidatePath("/settings");
  return { ok: "Saved." };
}

/** Lets whoever runs the site check that email works. */
export async function sendTestEmail(): Promise<AuthState> {
  const user = await requireAccount();
  if (!(await isSiteOwner(user.id))) return { error: "Only the site’s owner can do this." };
  if (!(await allow("testEmailUser", user.id))) return { error: TOO_MANY };
  try {
    await sendEmail({ to: user.email, subject: "Email is working", paragraphs: ["This is the test you asked for. Heritage can send email."] });
  } catch (e) {
    return { error: `It didn’t send: ${e instanceof Error ? e.message : "unknown error"}` };
  }
  return { ok: `Sent to ${user.email}. Check that it arrived, and not in spam.` };
}

/** Delete your account. The form says what happens to each family; "deletes" lists the ones deleted with it. */
export async function deleteMyAccount(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const me = await requireAccount();
  if (!(await allow("passwordUser", me.id))) return { error: TOO_MANY };
  const [user] = await db.select().from(users).where(eq(users.id, me.id));
  if (!(await verifyPassword(String(fd.get("password") ?? ""), user.passwordHash))) return { error: "That password is not right." };
  const agreed = fd.getAll("deletes").map(String);
  const result = await deleteAccount(me.id, me.name, agreed);
  if (result.error) return { error: result.error };
  afterResponse(async () => {
    if (user.emailVerifiedAt) {
      await trySendEmail({
        to: user.email,
        subject: "Your account was deleted",
        paragraphs: ["Your Heritage account has been deleted, as you asked. You won’t get any more emails from us."],
      });
    }
    await deleteQueuedFiles();
  });
  await endSession();
  redirect("/login?deleted=1");
}

export async function changePassword(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const me = await requireAccount();
  if (!(await allow("passwordUser", me.id))) return { error: TOO_MANY };
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("password") ?? "");
  const [user] = await db.select().from(users).where(eq(users.id, me.id));
  if (!(await verifyPassword(current, user.passwordHash))) return { error: "Your current password is not right." };
  const weak = passwordProblem(next, String(fd.get("confirm") ?? ""));
  if (weak) return { error: weak };
  const [updated] = await db
    .update(users)
    .set({ passwordHash: await hashPassword(next), sessionVersion: sql`${users.sessionVersion} + 1`, updatedAt: new Date() })
    .where(eq(users.id, me.id))
    .returning();
  await db.delete(accountTokens).where(and(eq(accountTokens.userId, me.id), eq(accountTokens.kind, "reset")));
  tellPasswordChanged(updated);
  // Other devices are signed out; this one gets a fresh session.
  await startSession(updated);
  return { ok: "Password changed. Other devices have been signed out." };
}

function tellPasswordChanged(user: typeof users.$inferSelect) {
  if (!emailEnabled() || !user.emailVerifiedAt) return;
  afterResponse(() =>
    trySendEmail({
      to: user.email,
      subject: "Your password was changed",
      paragraphs: ["The password for your Heritage account was just changed, and other devices were signed out."],
      action: { label: "This wasn’t me", path: "/forgot" },
      footer: "If this was you, there is nothing to do.",
    }),
  );
}

/** Set a new password from a reset link, emailed or made by an owner. */
export async function resetPassword(token: string, _prev: AuthState, fd: FormData): Promise<AuthState> {
  const password = String(fd.get("password") ?? "");
  const weak = passwordProblem(password, String(fd.get("confirm") ?? ""));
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
    const [before] = await tx.select().from(users).where(eq(users.id, link.userId)).for("update");
    // An emailed link only counts for the address it was sent to, and using it proves that address.
    if (!before || (link.email && link.email !== before.email)) return null;
    const [u] = await tx
      .update(users)
      .set({
        passwordHash,
        sessionVersion: sql`${users.sessionVersion} + 1`,
        emailVerifiedAt: before.emailVerifiedAt ?? (link.email ? new Date() : null),
        updatedAt: new Date(),
      })
      .where(eq(users.id, link.userId))
      .returning();
    return u ?? null;
  });
  if (!updated) return { error: "This reset link has expired or was already used. Ask for a new one." };
  tellPasswordChanged(updated);
  await startSession(updated);
  redirect("/tree");
}
