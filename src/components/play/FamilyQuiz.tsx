"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { Bird } from "@/components/Bird";
import { EmptyNest } from "@/components/PageHero";
import { chirp } from "@/lib/chirp";
import { makeQuiz, type Question } from "@/lib/quiz";
import { FamilyGraph, type TreeFamily, type TreePerson } from "@/lib/tree-layout";
import { useStored } from "@/lib/use-stored";

type P = TreePerson & { birthText: string | null };
const ROUND = 8;
const TILES = ["bg-sky", "bg-sun", "bg-pink", "bg-[#a9e39a]"];

export function FamilyQuiz({ people, families }: { people: P[]; families: TreeFamily[] }) {
  const graph = useMemo(() => new FamilyGraph(people, families), [people, families]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const [quiz, setQuiz] = useState<Question[] | null>(null);
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [right, setRight] = useState<boolean[]>([]);
  const [sound] = useStored("ft-sound", "off");

  const start = () => {
    setQuiz(makeQuiz(graph, people, ROUND, Math.random));
    setAt(0);
    setPicked(null);
    setRight([]);
  };

  if (!quiz)
    return (
      <div className="card flex flex-col items-center gap-5 p-8 text-center">
        <span className="blinks flex items-end">
          {people.slice(0, 5).map((p, i) => (
            <span key={p.id} className={i > 2 ? "hidden sm:block" : ""} style={{ "--blink": `${-i}s` } as React.CSSProperties}>
              <Bird name={p.name} size={92} plain={!p.isLiving} />
            </span>
          ))}
        </span>
        <p className="max-w-md text-lg font-bold">
          Grandparents against grandchildren? Pass the phone round and see who knows the family best.
        </p>
        <button type="button" onClick={start} className="btn-sun h-14 px-9 text-lg">
          Start the quiz
        </button>
      </div>
    );

  if (!quiz.length)
    return (
      <EmptyNest bird="Quizmaster" title="Not enough birds to quiz you on">
        Add at least four people and how they’re related, then come back.{" "}
        <Link className="link" href="/tree">
          Go to the tree
        </Link>
      </EmptyNest>
    );

  const score = right.filter(Boolean).length;
  if (at >= quiz.length)
    return (
      <div className="card pop-in flex flex-col items-center gap-4 p-8 text-center">
        <span className="flex flex-wrap justify-center">
          {right.map((ok, i) => (
            <span key={i} className={ok ? "hops origin-bottom" : "opacity-25 grayscale"} style={{ animationDelay: `${i * 110}ms` }}>
              <Bird name={`Winner ${i}`} size={64} />
            </span>
          ))}
        </span>
        <h2 className="font-display text-4xl">
          {score} out of {quiz.length}
        </h2>
        <p className="max-w-md text-muted">
          {score === quiz.length
            ? "Perfect. You could run the reunion."
            : score >= quiz.length * 0.6
              ? "You know this family well."
              : "Plenty still to find out. Have a wander round the tree and try again."}
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <button type="button" onClick={start} className="btn-primary">
            Play again
          </button>
          <Link href="/tree" className="btn-secondary">
            Back to the tree
          </Link>
        </div>
      </div>
    );

  const q = quiz[at];
  const answer = (o: string) => {
    if (picked) return;
    setPicked(o);
    setRight([...right, o === q.answer]);
    if (sound === "on") chirp(o, o === q.answer ? 4 : 1);
  };

  return (
    <div>
      <ol aria-label={`Question ${at + 1} of ${quiz.length}`} className="flex gap-1.5">
        {quiz.map((_, i) => (
          <li
            key={i}
            className={`h-3 flex-1 rounded-full ${right[i] === true ? "bg-accent" : right[i] === false ? "bg-coral" : i === at ? "bg-sun" : "bg-line"}`}
          />
        ))}
      </ol>
      <div key={at} className="pop-in mt-6">
        <div className="flex items-center gap-4">
          {q.about.length > 0 && (
            <span className="flex -space-x-4">
              {q.about.map((id) => {
                const p = byId.get(id)!;
                return <Avatar key={id} name={p.name} photoUrl={p.photoUrl} size={72} living={p.isLiving} className="ring-4 ring-white" />;
              })}
            </span>
          )}
          <h2 className="font-display text-[26px] leading-tight md:text-4xl">{q.text}</h2>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 md:gap-4">
          {q.options.map((o, i) => {
            const p = q.people ? byId.get(o)! : null;
            const isRight = o === q.answer;
            const shown = !picked ? TILES[i] : isRight ? "bg-accent text-white" : o === picked ? "bg-coral" : "bg-line opacity-60";
            return (
              <button
                key={o}
                type="button"
                aria-disabled={!!picked}
                onClick={() => answer(o)}
                className={`flex min-h-20 flex-col items-center justify-center gap-2 rounded-[28px] p-4 text-[17px] leading-tight font-extrabold transition-all duration-200 ease-spring ${shown} ${picked ? "" : "cursor-pointer hover:-translate-y-1 active:scale-95"}`}
              >
                {p && (
                  <span className={`origin-bottom ${picked && isRight ? "hops" : ""}`}>
                    {p.photoUrl ? (
                      <Avatar name={p.name} photoUrl={p.photoUrl} size={84} />
                    ) : (
                      <Bird name={p.name} size={84} plain={!p.isLiving} />
                    )}
                  </span>
                )}
                {p ? p.name : o.charAt(0).toUpperCase() + o.slice(1)}
                {picked && (isRight || o === picked) && (
                  <span className="text-sm font-bold">{isRight ? "Right answer" : "Not this time"}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className="mt-5 flex min-h-14 flex-wrap items-center justify-between gap-3" aria-live="polite">
          {picked && (
            <>
              <p className="font-bold">{q.because}</p>
              <button
                type="button"
                autoFocus
                className="btn-primary"
                onClick={() => {
                  setPicked(null);
                  setAt(at + 1);
                }}
              >
                {at + 1 === quiz.length ? "See your score" : "Next"}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
