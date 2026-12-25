import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { eq, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { sessionSecret } from "@/lib/session";

const { rateLimits } = schema;

export const LIMITS = {
  /** Wrong or right, per address from one place; and per place, for someone trying many addresses. */
  loginAccount: { max: 10, minutes: 15 },
  loginIp: { max: 50, minutes: 15 },
  /** Generous enough for a whole family signing up from one house. */
  signupIp: { max: 20, minutes: 60 },
  resetEmail: { max: 3, minutes: 60 },
  resetIp: { max: 20, minutes: 60 },
  confirmUser: { max: 5, minutes: 60 },
  /** Checking your current password (changing it, or deleting the account). */
  passwordUser: { max: 10, minutes: 15 },
  /** The public removal form: per place, and per address the confirmation goes to. */
  privacyIp: { max: 10, minutes: 60 },
  privacyEmail: { max: 3, minutes: 24 * 60 },
  joinUser: { max: 5, minutes: 24 * 60 },
  startUser: { max: 3, minutes: 24 * 60 },
  /** Messages and replies on the board. */
  boardUser: { max: 30, minutes: 10 },
  /** Asking for a message to be looked at. */
  reportUser: { max: 10, minutes: 60 },
  testEmailUser: { max: 5, minutes: 60 },
} as const;

/** Addresses and emails are stored only as keyed hashes. */
function hashed(name: string, id: string) {
  return `${name}:${createHmac("sha256", sessionSecret()).update(id).digest("hex").slice(0, 32)}`;
}

/** Count one attempt. Returns false once there have been too many. */
export async function allow(name: keyof typeof LIMITS, id: string): Promise<boolean> {
  const { max, minutes } = LIMITS[name];
  const resetAt = new Date(Date.now() + minutes * 60_000);
  const now = new Date();
  const [row] = await db
    .insert(rateLimits)
    .values({ key: hashed(name, id), count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} < ${now} then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} < ${now} then ${resetAt} else ${rateLimits.resetAt} end`,
      },
    })
    .returning({ count: rateLimits.count });
  return row.count <= max;
}

export async function clearLimit(name: keyof typeof LIMITS, id: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, hashed(name, id)));
}

export async function purgeLimits() {
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, new Date()));
}

/** Where the request came from. Vercel sets this header itself, so visitors can't forge it there. */
export async function clientIp() {
  const forwarded = ((await headers()).get("x-forwarded-for") ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  // Elsewhere only the last entry, added by the nearest proxy, can be trusted.
  return (process.env.VERCEL ? forwarded[0] : forwarded.at(-1)) || "unknown";
}

/** A hidden field people never see; automated sign-ups tend to fill every field in. */
export const TRAP_FIELD = "contact_ref";
export function looksAutomated(fd: FormData) {
  return !!String(fd.get(TRAP_FIELD) ?? "");
}
