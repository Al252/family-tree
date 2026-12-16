/**
 * A tiny signed-cookie session for the single shared app password.
 * Uses Web Crypto so it runs in both the proxy and server code.
 */

export const SESSION_COOKIE = "ft_session";
const MAX_AGE_DAYS = 30;

function secret() {
  return process.env.SESSION_SECRET || "dev-only-insecure-secret";
}

export function authEnabled() {
  return !!process.env.APP_PASSWORD;
}

function toHex(buf: ArrayBuffer) {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function hmac(message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret()),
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

export async function createSessionToken(now = Date.now()) {
  const expires = now + MAX_AGE_DAYS * 24 * 60 * 60 * 1000;
  const payload = `v1.${expires}`;
  return { token: `${payload}.${await hmac(payload)}`, expires: new Date(expires) };
}

export async function verifySessionToken(token: string | undefined, now = Date.now()) {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") return false;
  const expires = Number(parts[1]);
  if (!Number.isFinite(expires) || expires < now) return false;
  return safeEqual(parts[2], await hmac(`${parts[0]}.${parts[1]}`));
}

export async function checkPassword(input: string) {
  const expected = process.env.APP_PASSWORD ?? "";
  if (!expected) return true;
  // Compare HMACs so the comparison takes the same time whatever the input.
  return safeEqual(await hmac(`pw:${input}`), await hmac(`pw:${expected}`));
}
