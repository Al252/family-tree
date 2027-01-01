import { describe, expect, it } from "vitest";
import { FamilyGraph, layoutTree, CARD_W, CARD_H, type TreePerson, type TreeFamily } from "@/lib/tree-layout";

const person = (id: string): TreePerson => ({ id, name: id, label: "", sex: "unknown", isLiving: true, photoUrl: null });

// Walter + Margaret -> Thomas, Anne ; Thomas + Ruth -> Eleanor, Daniel ; Anne + James -> Sophie
const people = ["walter", "margaret", "thomas", "ruth", "anne", "james", "eleanor", "daniel", "sophie"].map(person);
const families: TreeFamily[] = [
  { id: "f1", partner1Id: "walter", partner2Id: "margaret", childIds: ["thomas", "anne"] },
  { id: "f2", partner1Id: "thomas", partner2Id: "ruth", childIds: ["eleanor", "daniel"] },
  { id: "f3", partner1Id: "james", partner2Id: "anne", childIds: ["sophie"] },
];
const g = new FamilyGraph(people, families);

function noOverlap(nodes: { x: number; y: number }[]) {
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i], b = nodes[j];
      const overlap = a.x < b.x + CARD_W && b.x < a.x + CARD_W && a.y < b.y + CARD_H && b.y < a.y + CARD_H;
      if (overlap) return false;
    }
  return true;
}

describe("layoutTree", () => {
  it("descendants view shows everyone below the root without overlaps", () => {
    const l = layoutTree(g, "walter", { view: "descendants" });
    expect(new Set(l.nodes.map((n) => n.id))).toEqual(new Set(people.map((p) => p.id)));
    expect(noOverlap(l.nodes)).toBe(true);
    const y = (id: string) => l.nodes.find((n) => n.id === id)!.y;
    expect(y("walter")).toBe(y("margaret"));
    expect(y("thomas")).toBeGreaterThan(y("walter"));
    expect(y("eleanor")).toBeGreaterThan(y("thomas"));
  });

  it("ancestors view puts parents above and centres the child under them", () => {
    const l = layoutTree(g, "eleanor", { view: "ancestors" });
    const n = (id: string) => l.nodes.find((x) => x.id === id)!;
    expect(n("thomas").y).toBeLessThan(n("eleanor").y);
    expect(n("walter").y).toBeLessThan(n("thomas").y);
    const union = (n("thomas").x + CARD_W + n("ruth").x) / 2;
    expect(n("eleanor").x + CARD_W / 2).toBeCloseTo(union);
    expect(noOverlap(l.nodes)).toBe(true);
    // sibling shown beside the focus
    expect(n("daniel").y).toBe(n("eleanor").y);
  });

  it("hourglass shows ancestors, siblings and descendants once each", () => {
    const g2 = new FamilyGraph(
      [...people, person("kid")],
      [...families, { id: "f4", partner1Id: "eleanor", partner2Id: null, childIds: ["kid"] }],
    );
    const l = layoutTree(g2, "eleanor", { view: "hourglass" });
    const ids = l.nodes.map((n) => n.id);
    expect(ids.filter((i) => i === "eleanor")).toHaveLength(1);
    expect(ids).toEqual(expect.arrayContaining(["walter", "thomas", "ruth", "daniel", "kid"]));
    expect(noOverlap(l.nodes)).toBe(true);
    expect(l.nodes.every((n) => n.x >= 0 && n.y >= 0)).toBe(true);
  });

  it("shows siblings beside someone whose parents are unknown, joined by a line", () => {
    const g3 = new FamilyGraph([person("ann"), person("bob"), person("cat")], [
      { id: "s", partner1Id: null, partner2Id: null, childIds: ["ann", "bob", "cat"] },
    ]);
    for (const view of ["hourglass", "ancestors"] as const) {
      const l = layoutTree(g3, "ann", { view });
      expect(l.nodes.map((n) => n.id).sort()).toEqual(["ann", "bob", "cat"]);
      expect(new Set(l.nodes.map((n) => n.y)).size).toBe(1);
      expect(noOverlap(l.nodes)).toBe(true);
      expect(l.links.map((x) => [x.sibling, x.child])).toEqual([["ann", "bob"], ["ann", "cat"]]);
    }
  });

  it("survives loops in bad data", () => {
    const loop = new FamilyGraph([person("a"), person("b")], [
      { id: "x", partner1Id: "a", partner2Id: null, childIds: ["b"] },
      { id: "y", partner1Id: "b", partner2Id: null, childIds: ["a"] },
    ]);
    expect(() => layoutTree(loop, "a", { view: "hourglass" })).not.toThrow();
  });
});

describe("everyone view", () => {
  it("places every person once, without overlaps, generations in rows", () => {
    const l = layoutTree(g, "", { view: "everyone" });
    const ids = l.nodes.map((n) => n.id);
    expect(new Set(ids)).toEqual(new Set(people.map((p) => p.id)));
    expect(ids.length).toBe(people.length);
    expect(noOverlap(l.nodes)).toBe(true);
    const y = (id: string) => l.nodes.find((n) => n.id === id)!.y;
    expect(y("thomas")).toBeGreaterThan(y("walter"));
    expect(y("sophie")).toBeGreaterThan(y("anne"));
  });

  it("joins two separate families married together with a dashed link", () => {
    // Ruth's parents form their own branch; Ruth is drawn once, under Thomas.
    const ps = [...people, person("ruthdad"), person("ruthmum"), person("loner")];
    const fs = [...families, { id: "f4", partner1Id: "ruthdad", partner2Id: "ruthmum", childIds: ["ruth"] }];
    const l = layoutTree(new FamilyGraph(ps, fs), "", { view: "everyone" });
    expect(l.nodes.length).toBe(ps.length);
    expect(noOverlap(l.nodes)).toBe(true);
    expect(l.links.length).toBeGreaterThan(0);
  });

  it("joins siblings whose parents are unknown, level with each other", () => {
    // Ruth married into the family; her sister Vera is known, their parents aren't.
    const l = layoutTree(
      new FamilyGraph([...people, person("vera")], [...families, { id: "s", partner1Id: null, partner2Id: null, childIds: ["ruth", "vera"] }]),
      "",
      { view: "everyone" },
    );
    const y = (id: string) => l.nodes.find((n) => n.id === id)!.y;
    expect(y("vera")).toBe(y("ruth"));
    expect(noOverlap(l.nodes)).toBe(true);
    expect(l.links.filter((x) => x.sibling).map((x) => [x.sibling, x.child].sort())).toEqual([["ruth", "vera"]]);
  });
});
