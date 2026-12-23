import { kinship } from "./kinship";
import type { FamilyGraph } from "./tree-layout";

export interface Question {
  text: string;
  options: string[];
  answer: string;
  /** Shown after answering. */
  because: string;
  /** Person ids to picture above the question. */
  about: string[];
  /** Options are people (drawn as birds) rather than words. */
  people: boolean;
}

type QuizPerson = { id: string; name: string; birthText: string | null };

/** The year of a date we can be sure of: not "abt 1890" or "bef 1900". */
const year = (t: string | null) => (/^(\d{1,2} )?((jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* )?\d{4}$/i.test(t?.trim() ?? "") ? Number(t!.trim().slice(-4)) : null);

/** Questions with one right answer, made from what the tree already says. `random` is passed in so tests can fix it. */
export function makeQuiz(g: FamilyGraph, people: QuizPerson[], count: number, random: () => number): Question[] {
  const shuffle = <T>(list: T[]) => {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  // Two people with one name can't be told apart in a question.
  const times = new Map<string, number>();
  for (const p of people) times.set(p.name, (times.get(p.name) ?? 0) + 1);
  const named = people.filter((p) => times.get(p.name) === 1);
  if (named.length < 4) return [];

  const words = ["father", "mother", "grandmother", "grandfather", "aunt", "uncle", "first cousin", "sister", "brother", "daughter", "son", "granddaughter", "grandson", "niece", "nephew"];
  const pairs: { a: QuizPerson; b: QuizPerson; word: string }[] = [];
  const some = shuffle(named).slice(0, 40); // enough variety, without comparing thousands of people
  for (const a of some)
    for (const b of some) {
      const word = kinship(g, a.id, b.id);
      if (word) pairs.push({ a, b, word });
    }

  const who: Question[] = [];
  const what: Question[] = [];
  for (const { a, b, word } of shuffle(pairs)) {
    const others = shuffle(named.filter((p) => p.id !== a.id && p.id !== b.id && kinship(g, a.id, p.id) !== word)).slice(0, 3);
    if (who.length < count && others.length === 3 && !who.some((q) => q.about[0] === a.id)) {
      who.push({ text: `Who is ${a.name}’s ${word}?`, options: shuffle([b, ...others]).map((p) => p.id), answer: b.id, because: `${b.name} is ${a.name}’s ${word}.`, about: [a.id], people: true });
    } else if (what.length < count && word !== "partner" && !what.some((q) => q.about[0] === a.id)) {
      const wrong = shuffle(words.filter((w) => w !== word)).slice(0, 3);
      what.push({ text: `What is ${b.name} to ${a.name}?`, options: shuffle([word, ...wrong]), answer: word, because: `${b.name} is ${a.name}’s ${word}.`, about: [a.id, b.id], people: false });
    }
    if (who.length >= count && what.length >= count) break;
  }

  const born: Question[] = [];
  const dated = shuffle(named.flatMap((p) => (year(p.birthText) ? [{ p, y: year(p.birthText)! }] : [])));
  for (let i = 0; i + 1 < dated.length && born.length < count; i += 2) {
    const [x, y] = [dated[i], dated[i + 1]];
    if (x.y === y.y) continue;
    const older = x.y < y.y ? x : y;
    const younger = older === x ? y : x;
    born.push({
      text: `Who was born first, ${x.p.name} or ${y.p.name}?`,
      options: [x.p.id, y.p.id],
      answer: older.p.id,
      because: `${older.p.name} was born in ${older.y}, ${younger.p.name} in ${younger.y}.`,
      about: [],
      people: true,
    });
  }

  // Take turns between the kinds, so no quiz is all of one sort.
  const mixed: Question[] = [];
  for (let i = 0; mixed.length < count && i < count; i++) for (const kind of [who, born, what]) if (kind[i] && mixed.length < count) mixed.push(kind[i]);
  return mixed;
}
