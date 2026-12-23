"use client";

import { useEffect, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { kinship } from "@/lib/kinship";
import type { FamilyGraph } from "@/lib/tree-layout";
import { CloseButton, type CanvasPerson } from "./TreeCanvas";

/** Asks for the second person, then says what they are to each other and through whom, as the light on the tree gets there. */
export function RelatedCard({
  link,
  chain,
  run,
  graph,
  byId,
  meId,
  onClose,
  onAgain,
}: {
  link: { from: string; to: string | null };
  chain: string[] | null;
  /** Seconds the light takes. */
  run: number;
  graph: FamilyGraph;
  byId: Map<string, CanvasPerson>;
  meId: string | null;
  onClose: () => void;
  onAgain: () => void;
}) {
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (!link.to) return;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t = window.setTimeout(() => setTold(true), calm ? 0 : run * 1000);
    return () => window.clearTimeout(t);
  }, [link.to, run]);

  const from = byId.get(link.from);
  const to = link.to ? byId.get(link.to) : null;
  if (!from) return null;
  const mine = link.from === meId;
  const word = link.to ? kinship(graph, link.from, link.to) : null;
  const pair = mine ? `you and ${to?.name}` : `${from.name} and ${to?.name}`;
  const answer = !chain ? `The tree doesn’t join ${pair} yet` : word ? `${mine ? "Your" : `${from.name}’s`} ${word}` : "Joined by marriage";

  return (
    <div
      data-no-pan
      role="status"
      className="rise glass absolute inset-x-3 bottom-[max(92px,calc(80px+env(safe-area-inset-bottom)))] mx-auto max-w-xl cursor-auto rounded-[28px] p-4 md:bottom-6 md:p-5"
    >
      <CloseButton label="Close" onClick={onClose} className="absolute top-3.5 right-3.5" />
      {!to ? (
        <div className="flex items-center gap-4 pr-10">
          <Avatar name={from.name} photoUrl={from.photoUrl} size={52} />
          <div>
            <p className="title-2">How are {mine ? "you" : "they"} related?</p>
            <p className="mt-0.5 text-[15px] text-muted">
              Choose anyone on the tree to see what they are to {mine ? "you" : from.name}.
            </p>
          </div>
        </div>
      ) : (
        <>
          <p className="pr-10 text-[15px] text-muted">{chain ? to.name : ""}</p>
          <p
            className={`pr-10 text-[26px] leading-tight font-semibold tracking-tight text-balance transition-[opacity,filter,transform] duration-500 ease-out md:text-[32px] ${told || !chain ? "" : "translate-y-1 opacity-0 blur-md"}`}
          >
            {answer}
          </p>
          {chain && (
            <ol className="mt-4 flex items-start overflow-x-auto pb-1">
              {chain.map((id, i) => {
                const p = byId.get(id)!;
                return (
                  <li key={id} className="flex shrink-0 items-start [animation:rise_500ms_var(--ease-out)_backwards]" style={{ animationDelay: `${(i / chain.length) * run * 1000}ms` }}>
                    {i > 0 && <span aria-hidden="true" className="mt-[21px] h-[2.5px] w-5 rounded-full bg-accent" />}
                    <span className="flex w-[74px] flex-col items-center gap-1.5 text-center text-[13px] leading-tight">
                      <Avatar name={p.name} photoUrl={p.photoUrl} size={44} />
                      <span className="line-clamp-2">{id === meId ? "You" : p.name}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <button type="button" onClick={onAgain} className="btn-secondary mt-4 w-full">
            Choose someone else
          </button>
        </>
      )}
    </div>
  );
}
