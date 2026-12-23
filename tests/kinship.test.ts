import { describe, expect, it } from "vitest";
import { kinPath, kinship } from "@/lib/kinship";
import { FamilyGraph, type TreeFamily, type TreePerson } from "@/lib/tree-layout";

const person = (id: string, sex: TreePerson["sex"] = "unknown"): TreePerson => ({ id, name: id, label: "", sex, isLiving: true, photoUrl: null });
const fam = (id: string, partner1Id: string | null, partner2Id: string | null, ...childIds: string[]): TreeFamily => ({ id, partner1Id, partner2Id, childIds });

// Walter + Margaret -> Thomas, Anne ; Thomas + Ruth -> Eleanor, Daniel ; Anne + James -> Sophie
// Eleanor + Sam -> Leo -> Mia ; Sophie -> Max ; Ruth's mother is Joan
const g = new FamilyGraph(
  [
    person("walter", "male"), person("margaret", "female"), person("thomas", "male"), person("ruth", "female"), person("anne", "female"),
    person("james", "male"), person("eleanor", "female"), person("daniel", "male"), person("sophie", "female"), person("sam", "male"),
    person("leo", "male"), person("mia", "female"), person("max", "male"), person("joan", "female"), person("x"), person("y"), person("loner"),
  ],
  [
    fam("f1", "walter", "margaret", "thomas", "anne"),
    fam("f2", "thomas", "ruth", "eleanor", "daniel"),
    fam("f3", "james", "anne", "sophie"),
    fam("f4", "eleanor", "sam", "leo"),
    fam("f5", "leo", null, "mia"),
    fam("f6", "sophie", null, "max"),
    fam("f7", "joan", null, "ruth"),
    fam("f8", null, null, "x", "y"),
  ],
);

describe("kinship", () => {
  it.each([
    ["eleanor", "thomas", "father"],
    ["thomas", "eleanor", "daughter"],
    ["eleanor", "daniel", "brother"],
    ["eleanor", "margaret", "grandmother"],
    ["leo", "walter", "great-grandfather"],
    ["mia", "walter", "great-great-grandfather"],
    ["walter", "mia", "great-great-granddaughter"],
    ["eleanor", "anne", "aunt"],
    ["leo", "anne", "great-aunt"],
    ["anne", "leo", "great-nephew"],
    ["leo", "daniel", "uncle"],
    ["eleanor", "sophie", "first cousin"],
    ["leo", "sophie", "first cousin once removed"],
    ["leo", "max", "second cousin"],
    ["mia", "max", "second cousin once removed"],
    ["eleanor", "sam", "partner"],
    ["sam", "ruth", "mother-in-law"],
    ["sam", "daniel", "brother-in-law"],
    ["ruth", "sam", "son-in-law"],
    ["eleanor", "james", "uncle by marriage"],
    ["sam", "margaret", "partner’s grandmother"],
    ["x", "y", "sibling"],
  ])("to %s, %s is their %s", (a, b, word) => expect(kinship(g, a, b)).toBe(word));

  it("has no word for people who are not related", () => {
    expect(kinship(g, "eleanor", "loner")).toBeNull();
    expect(kinship(g, "eleanor", "eleanor")).toBeNull();
  });
});

describe("kinPath", () => {
  it("goes through the people who connect them", () => {
    expect(kinPath(g, "leo", "walter")).toEqual(["leo", "eleanor", "thomas", "walter"]);
    expect(kinPath(g, "x", "y")).toEqual(["x", "y"]);
    expect(kinPath(g, "sam", "joan")).toEqual(["sam", "eleanor", "ruth", "joan"]);
    expect(kinPath(g, "leo", "loner")).toBeNull();
  });
});
