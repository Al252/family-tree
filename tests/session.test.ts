import { describe, expect, it, vi } from "vitest";
import { createSessionToken, verifySessionToken } from "@/lib/session";

vi.mock("server-only", () => ({}));
const { hashPassword, verifyPassword, newLinkToken, hashToken } = await import("@/server/passwords");

const id = "0b7f2a8e-4c1d-4f3a-9e2b-1a2b3c4d5e6f";

describe("session tokens", () => {
  it("round-trips the user id and version", async () => {
    const { token } = await createSessionToken(id, 3);
    expect(await verifySessionToken(token)).toMatchObject({ userId: id, version: 3 });
  });

  it("rejects tampered, expired and old-style tokens", async () => {
    const { token } = await createSessionToken(id, 1);
    const parts = token.split(".");
    expect(await verifySessionToken([parts[0], id, "2", parts[3], parts[4]].join("."))).toBeNull();
    const old = await createSessionToken(id, 1, Date.now() - 31 * 24 * 60 * 60 * 1000);
    expect(await verifySessionToken(old.token)).toBeNull();
    expect(await verifySessionToken("v1.99999999999999.abc")).toBeNull();
    expect(await verifySessionToken(undefined)).toBeNull();
  });
});

describe("passwords", () => {
  it("hashes with a salt and verifies", async () => {
    const a = await hashPassword("correct horse");
    const b = await hashPassword("correct horse");
    expect(a).not.toBe(b);
    expect(await verifyPassword("correct horse", a)).toBe(true);
    expect(await verifyPassword("wrong horse", a)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });

  it("stores only a hash of link tokens", () => {
    const { token, hash } = newLinkToken();
    expect(hash).not.toContain(token);
    expect(hashToken(token)).toBe(hash);
  });
});
