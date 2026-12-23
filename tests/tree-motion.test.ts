import { describe, expect, it } from "vitest";
import { Camera } from "@/lib/camera";
import { findPeople } from "@/lib/find";
import { lifetimes } from "@/lib/lifetimes";
import { CARD_W, FamilyGraph, PERCH, layoutTree, tracePath, type TreeFamily, type TreePerson } from "@/lib/tree-layout";

const person = (id: string, name: string, sex: TreePerson["sex"] = "unknown"): TreePerson => ({ id, name, label: "", sex, isLiving: true, photoUrl: null });
const people = [
  person("walter", "Walter Hart", "male"),
  person("margaret", "Margaret Hart", "female"),
  person("thomas", "Thomas Hart", "male"),
  person("anne", "Anne Kelly", "female"),
  person("eleanor", "Eleanor Hart", "female"),
  person("finn", "Finn Kelly", "male"),
];
const families: TreeFamily[] = [
  { id: "f1", partner1Id: "walter", partner2Id: "margaret", childIds: ["thomas", "anne"] },
  { id: "f2", partner1Id: "thomas", partner2Id: null, childIds: ["eleanor"] },
  { id: "f3", partner1Id: "anne", partner2Id: null, childIds: ["finn"] },
];
const g = new FamilyGraph(people, families);

const settle = (c: Camera) => {
  let n = 0;
  while (c.tick(1 / 60) && n < 1000) n++;
  return n;
};

describe("camera", () => {
  const make = () => {
    const c = new Camera(() => {});
    c.setSize(1000, 800);
    c.setWorld(2000, 1500);
    return c;
  };

  it("flies to exactly the asked-for place and stops", () => {
    const c = make();
    c.fly(600, 400, 1.5, 500, 400);
    expect(settle(c)).toBeLessThan(240);
    expect(c.view.k).toBeCloseTo(1.5);
    expect(c.view.x + 600 * c.view.k).toBeCloseTo(500);
    expect(c.view.y + 400 * c.view.k).toBeCloseTo(400);
  });

  it("keeps moving when let go at speed, and comes to rest inside the edges however hard it is thrown", () => {
    const c = make();
    c.grab();
    c.release(-600, 0);
    c.tick(1 / 60);
    expect(c.view.x).toBeLessThan(0);
    c.release(90000, 90000);
    settle(c);
    expect(c.view.x).toBeLessThanOrEqual(500.5);
    expect(c.view.y).toBeLessThanOrEqual(400.5);
  });

  it("stands still while held, and springs back from too much zoom", () => {
    const c = make();
    c.release(500, 500);
    c.grab();
    expect(c.tick(1 / 60)).toBe(false);
    for (let i = 0; i < 40; i++) c.zoom(1.2, 500, 400);
    expect(c.view.k).toBeGreaterThan(c.maxK);
    c.release();
    settle(c);
    expect(c.view.k).toBeCloseTo(c.maxK);
  });

  it("jumps for people who ask for less motion", () => {
    const c = make();
    c.still = true;
    c.fly(600, 400, 1, 500, 400);
    expect(c.view).toEqual({ k: 1, x: -100, y: 0 });
  });
});

describe("tracePath", () => {
  it("runs from the first person to the last, reaching everyone between in order", () => {
    const layout = layoutTree(g, "", { view: "everyone" });
    const t = tracePath(g, layout, ["eleanor", "thomas", "walter", "anne", "finn"])!;
    const at = (id: string) => {
      const n = layout.nodes.find((x) => x.id === id)!;
      return [n.x + CARD_W / 2, n.y + PERCH];
    };
    expect(t.points[0]).toEqual(at("eleanor"));
    expect(t.points.at(-1)).toEqual(at("finn"));
    expect(t.reached[0]).toBe(0);
    expect(t.reached.at(-1)).toBe(1);
    expect([...t.reached].sort((a, b) => a - b)).toEqual(t.reached);
  });
  it("gives nothing when someone isn't drawn", () => {
    expect(tracePath(g, layoutTree(g, "eleanor", { view: "ancestors" }), ["eleanor", "finn"])).toBeNull();
  });
});

describe("lifetimes", () => {
  it("works out missing birth years from relatives, and marks them as guesses", () => {
    const dated = people.map((p) => ({ ...p, birthYear: p.id === "thomas" ? 1950 : null, deathYear: p.id === "walter" ? 1998 : null, isLiving: p.id !== "walter" }));
    const l = lifetimes(g, dated, 2026);
    expect(l.get("thomas")).toEqual({ born: 1950, died: null, guessed: false });
    expect(l.get("walter")).toEqual({ born: 1922, died: 1998, guessed: true });
    expect(l.get("eleanor")!.born).toBe(1978);
    expect(l.get("finn")!.born).toBeGreaterThan(l.get("anne")!.born!);
  });
  it("leaves the year open when nobody has a date", () => {
    const l = lifetimes(g, people.map((p) => ({ ...p, birthYear: null, deathYear: null })), 2026);
    expect(l.get("anne")!.born).toBeNull();
  });
});

describe("findPeople", () => {
  const ids = (q: string, me: string | null = "eleanor") => findPeople(g, q, me).map((f) => f.id);
  it("finds by the start of any name, ignoring accents and case", () => {
    expect(ids("kel")).toEqual(["anne", "finn"]);
    expect(ids("margaret h")).toEqual(["margaret"]);
    expect(ids("  ")).toEqual([]);
  });
  it("finds by what someone is to you", () => {
    expect(ids("my grandmother")).toEqual(["margaret"]);
    expect(ids("cousin")).toEqual(["finn"]);
    expect(ids("cousin", null)).toEqual([]);
  });
});
