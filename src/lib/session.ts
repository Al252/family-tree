/**
 * Signed-cookie sessions for user accounts.
 * The cookie holds the user id, a session version and an expiry, signed with SESSION_SECRET.
 * Uses Web Crypto so it runs in both the proxy and server code. The proxy only checks the
 * signature; server code also checks the user still exists and the session version matches,
 * so changing a password or removing someone signs them out everywhere.
 */

export const SESSION_COOKIE = "ft_session";
export const MAX_AGE_DAYS = 30;

/** Without a real secret anyone could forge a sign-in, so a live site refuses to run without one. */
export function sessionSecret() {
  const value = process.env.SESSION_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET is not set.");
  return "dev-only-insecure-secret";
}

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(sessionSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export interface SessionClaims {
  userId: string;
  version: number;
  expires: number;
}

export async function createSessionToken(userId: string, version: number, now = Date.now()) {
  const expires = now + MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const payload = `v2.${userId}.${version}.${expires}`;
  return { token: `${payload}.${await hmac(payload)}`, expires: new Date(expires) };
}

export async function verifySessionToken(token: string | undefined, now = Date.now()): Promise<SessionClaims | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 5 || parts[0] !== "v2") return null;
  const [, userId, v, e, sig] = parts;
  const version = Number(v);
  const expires = Number(e);
  if (!/^[0-9a-f-]{36}$/i.test(userId) || !Number.isInteger(version) || !Number.isFinite(expires) || expires < now) return null;
  if (!safeEqual(sig, await hmac(parts.slice(0, 4).join(".")))) return null;
  return { userId, version, expires };
}
