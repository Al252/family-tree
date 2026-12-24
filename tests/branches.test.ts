import { describe, expect, it } from "vitest";
import { FamilyGraph, type TreePerson } from "@/lib/tree-layout";
import { branchMembers, branchesContaining, successionMode, tallyVotes } from "@/lib/branches";

const p = (id: string): TreePerson => ({ id, name: id, label: "", sex: "unknown", isLiving: true, photoUrl: null });

// grandpa + grandma -> dad, aunt; dad + mum -> me, sis; aunt + uncle -> cousin. otherGran is mum's mother.
const people = ["grandpa", "grandma", "dad", "aunt", "mum", "me", "sis", "uncle", "cousin", "otherGran"].map(p);
const families = [
  { id: "f1", partner1Id: "grandpa", partner2Id: "grandma", childIds: ["dad", "aunt"] },
  { id: "f2", partner1Id: "dad", partner2Id: "mum", childIds: ["me", "sis"] },
  { id: "f3", partner1Id: "uncle", partner2Id: "aunt", childIds: ["cousin"] },
  { id: "f4", partner1Id: null, partner2Id: "otherGran", childIds: ["mum"] },
];
const g = new FamilyGraph(people, families);

describe("branchMembers", () => {
  it("takes descendants and the partners who married in, not their parents", () => {
    expect([...branchMembers(g, "grandpa")].sort()).toEqual(
      ["aunt", "cousin", "dad", "grandma", "grandpa", "me", "mum", "sis", "uncle"].sort(),
    );
    expect([...branchMembers(g, "dad")].sort()).toEqual(["dad", "me", "mum", "sis"]);
    expect(branchMembers(g, "nobody").size).toBe(0);
  });

  it("picks the innermost branch first", () => {
    const bs = [
      { id: "top", members: branchMembers(g, "grandpa") },
      { id: "dad", members: branchMembers(g, "dad") },
      { id: "aunt", members: branchMembers(g, "aunt") },
    ];
    expect(branchesContaining(bs, "me").map((b) => b.id)).toEqual(["dad", "top"]);
    expect(branchesContaining(bs, "cousin").map((b) => b.id)).toEqual(["aunt", "top"]);
    expect(branchesContaining(bs, "otherGran")).toEqual([]);
  });
});

describe("succession", () => {
  it("claims when one person is eligible, votes when several are", () => {
    expect(successionMode(0)).toBeNull();
    expect(successionMode(1)).toBe("claim");
    expect(successionMode(3)).toBe("election");
  });

  it("counts votes and breaks ties by who got there first", () => {
    const t = (s: number) => new Date(2026, 0, 1, 0, 0, s);
    expect(tallyVotes([]).winner).toBeNull();
    expect(tallyVotes([{ candidateUserId: "a", createdAt: t(1) }, { candidateUserId: "b", createdAt: t(2) }, { candidateUserId: "b", createdAt: t(3) }]).winner).toBe("b");
    expect(
      tallyVotes([
        { candidateUserId: "b", createdAt: t(4) },
        { candidateUserId: "a", createdAt: t(1) },
        { candidateUserId: "b", createdAt: t(2) },
        { candidateUserId: "a", createdAt: t(5) },
      ]).winner,
    ).toBe("b");
  });
});

describe("claimOutcome", async () => {
  const { claimOutcome } = await import("@/lib/branches");
  const base = { asked: 4, approvals: 0, rejections: 0, timeUp: false, hasLeaders: false };
  it("settles early on a majority of everyone asked", () => {
    expect(claimOutcome({ ...base, approvals: 3 })).toBe("approved");
    expect(claimOutcome({ ...base, rejections: 3 })).toBe("rejected");
    expect(claimOutcome({ ...base, approvals: 2, rejections: 2 })).toBe("pending");
    expect(claimOutcome({ ...base, asked: 3, approvals: 2 })).toBe("approved");
  });
  it("waits for the head and second's deadline even with a majority approving, but a majority rejecting ends it", () => {
    expect(claimOutcome({ ...base, approvals: 4, hasLeaders: true })).toBe("pending");
    expect(claimOutcome({ ...base, rejections: 3, hasLeaders: true })).toBe("rejected");
  });
  it("when the time is up, the answers given decide; silence or a tie lets it stand", () => {
    expect(claimOutcome({ ...base, timeUp: true })).toBe("approved");
    expect(claimOutcome({ ...base, approvals: 1, rejections: 1, timeUp: true })).toBe("approved");
    expect(claimOutcome({ ...base, approvals: 1, rejections: 2, timeUp: true })).toBe("rejected");
  });
});
