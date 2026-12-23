import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import { sendEmail, trySendEmail } from "@/server/email";
import { hashToken, newLinkToken } from "@/server/passwords";

/** One-time links sent by email: confirming an address, and choosing a new password. */

const { accountTokens, users } = schema;
const CONFIRM_DAYS = 3;
const RESET_MINUTES = 60;
const inMinutes = (n: number) => new Date(Date.now() + n * 60_000);

/** Email a link that proves `email` belongs to this account. Any earlier link stops working. Throws if it can't be sent. */
export async function sendConfirmation(userId: string, email: string) {
  const { token, hash } = newLinkToken();
  await db.delete(accountTokens).where(and(eq(accountTokens.userId, userId), eq(accountTokens.kind, "confirm")));
  await db.insert(accountTokens).values({ tokenHash: hash, kind: "confirm", userId, email, expiresAt: inMinutes(CONFIRM_DAYS * 24 * 60) });
  // No name here: sign-up is open, so a stranger could use it to put their own words in this email.
  await sendEmail({
    to: email,
    subject: "Confirm your email address",
    paragraphs: ["Someone used this address for a Family Tree account. If that was you, confirm it to find your family or start a new one, and to get notices by email."],
    action: { label: "Confirm email", path: `/confirm/${token}` },
    footer: `This link works once, for ${CONFIRM_DAYS} days. If it wasn’t you, ignore this email.`,
  });
}

/** Email a reset link if there is an account with this address. Says nothing either way. */
export async function sendPasswordReset(email: string) {
  const [u] = await db.select({ id: users.id }).from(users).where(eq(users.email, email));
  if (!u) return;
  const { token, hash } = newLinkToken();
  await db.delete(accountTokens).where(and(eq(accountTokens.userId, u.id), eq(accountTokens.kind, "reset")));
  await db.insert(accountTokens).values({ tokenHash: hash, kind: "reset", userId: u.id, email, expiresAt: inMinutes(RESET_MINUTES) });
  await trySendEmail({
    to: email,
    subject: "Reset your password",
    paragraphs: ["Someone asked to reset the password for your Family Tree account. If that was you, choose a new one here."],
    action: { label: "Choose a new password", path: `/reset/${token}` },
    footer: "This link works once, for 1 hour. If it wasn’t you, ignore this email: your password has not changed.",
  });
}

export async function findConfirmation(token: string) {
  const [row] = await db
    .select()
    .from(accountTokens)
    .where(
      and(
        eq(accountTokens.tokenHash, hashToken(token)),
        eq(accountTokens.kind, "confirm"),
        isNull(accountTokens.usedAt),
        gt(accountTokens.expiresAt, new Date()),
      ),
    );
  return row?.userId && row.email ? { id: row.id, userId: row.userId, email: row.email } : null;
}

/** A new address waiting to be confirmed, if it differs from the account's current one. */
export async function pendingEmailChange(userId: string, currentEmail: string) {
  const [row] = await db
    .select({ email: accountTokens.email })
    .from(accountTokens)
    .where(and(eq(accountTokens.userId, userId), eq(accountTokens.kind, "confirm"), isNull(accountTokens.usedAt), gt(accountTokens.expiresAt, new Date())));
  return row?.email && row.email !== currentEmail ? row.email : null;
}
