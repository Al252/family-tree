import { describe, expect, it } from "vitest";
import { birdFor } from "@/lib/birds";
import { kinship } from "@/lib/kinship";
import { makeQuiz } from "@/lib/quiz";
import { FamilyGraph } from "@/lib/tree-layout";

const people = [
  ["walter", "male", "1921"], ["margaret", "female", "abt 1924"], ["thomas", "male", "1950"], ["ruth", "female", "3 Mar 1952"],
  ["eleanor", "female", "1981"], ["daniel", "male", "1984"], ["leo", "male", "2012"],
].map(([id, sex, birthText]) => ({ id, name: id, label: "", sex: sex as "male" | "female", isLiving: true, photoUrl: null, birthText }));
const g = new FamilyGraph(people, [
  { id: "1", partner1Id: "walter", partner2Id: "margaret", childIds: ["thomas"] },
  { id: "2", partner1Id: "thomas", partner2Id: "ruth", childIds: ["eleanor", "daniel"] },
  { id: "3", partner1Id: "eleanor", partner2Id: null, childIds: ["leo"] },
]);
/** A repeatable stand-in for Math.random. */
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

describe("makeQuiz", () => {
  it("only asks questions with exactly one right answer", () => {
    for (let seed = 1; seed < 60; seed++) {
      const quiz = makeQuiz(g, people, 8, seeded(seed));
      expect(quiz.length).toBe(8);
      for (const q of quiz) {
        expect(new Set(q.options).size).toBe(q.options.length);
        expect(q.options).toContain(q.answer);
        const word = /^Who is .+’s (.+)\?$/.exec(q.text)?.[1];
        if (word) expect(q.options.filter((o) => kinship(g, q.about[0], o) === word)).toEqual([q.answer]);
        expect(q.text).not.toMatch(/born first.*margaret/); // her year is only a guess
      }
    }
  });
  it("has nothing to ask about a tree that is too small", () => {
    expect(makeQuiz(g, people.slice(0, 3), 8, seeded(1))).toEqual([]);
  });
});

describe("birdFor", () => {
  it("gives a name the same bird every time, whatever its case", () => {
    expect(birdFor("Eleanor Hart")).toEqual(birdFor(" eleanor hart "));
  });
  it("gives different names a good spread of birds", () => {
    const seen = new Set(Array.from({ length: 200 }, (_, i) => birdFor(`Person ${i}`).species));
    expect(seen.size).toBe(12);
  });
});
