import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { passwordProblem } = await import("@/server/passwords");

describe("new passwords", () => {
  it("must be long enough and typed the same twice", () => {
    expect(passwordProblem("short", "short")).toMatch(/8 characters/);
    expect(passwordProblem("password1", "password2")).toMatch(/don’t match/);
    expect(passwordProblem("password1", "")).toMatch(/don’t match/);
    expect(passwordProblem("password1", "password1")).toBeNull();
  });
});
