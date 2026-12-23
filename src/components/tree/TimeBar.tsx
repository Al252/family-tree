"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PauseIcon, RunIcon } from "@/components/icons";
import type { Lifetime } from "@/lib/lifetimes";
import { CloseButton, type CanvasPerson } from "./TreeCanvas";

const PLAY_SECONDS = 11;

/** A ruler of years to drag along. The tree shows who was here in the year under the needle. */
export function TimeBar({
  year,
  from,
  to,
  people,
  lives,
  onYear,
  onClose,
}: {
  year: number;
  from: number;
  to: number;
  people: CanvasPerson[];
  lives: Map<string, Lifetime>;
  onYear: (y: number) => void;
  onClose: () => void;
}) {
  const [playing, setPlaying] = useState(false);
  const at = useRef(year);
  useEffect(() => {
    at.current = year;
  }, [year]);

  const span = Math.max(1, to - from);
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let last = 0;
    let exact = at.current;
    const step = (now: number) => {
      if (last) exact += ((now - last) / 1000) * (span / PLAY_SECONDS);
      last = now;
      if (exact >= to) {
        onYear(to);
        setPlaying(false);
        return;
      }
      if (Math.floor(exact) !== at.current) onYear(Math.floor(exact));
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, span, to, onYear]);

  const births = useMemo(() => {
    const map = new Map<number, string[]>();
    for (const p of people) if (p.birthYear) map.set(p.birthYear, [...(map.get(p.birthYear) ?? []), p.name]);
    return map;
  }, [people]);
  const here = [...lives.values()].filter((l) => (l.born ?? -Infinity) <= year && (l.died === null || l.died >= year)).length;
  const guessed = [...lives.values()].some((l) => l.guessed);

  // The latest birth stays on show for a few years, so it can be read while time runs.
  let news: string | null = null;
  for (let y = year; y > year - 4 && !news; y--) {
    const born = births.get(y);
    if (born) news = born.length > 2 ? `${born.length} people are born` : `${born.join(" and ")} ${born.length > 1 ? "are" : "is"} born`;
  }

  // Ticks thin out for long spans, and rise towards the needle.
  const every = span > 260 ? 5 : span > 130 ? 2 : 1;
  const ticks = Array.from({ length: Math.floor(span / every) + 1 }, (_, i) => from + i * every);
  const pos = (y: number) => `${((y - from) / span) * 100}%`;

  return (
    <div
      data-no-pan
      className="rise glass absolute inset-x-3 bottom-[max(92px,calc(80px+env(safe-area-inset-bottom)))] mx-auto max-w-3xl cursor-auto rounded-[28px] p-4 md:bottom-6 md:px-6 md:py-5"
    >
      <div className="flex items-center gap-4">
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play through the years"}
          onClick={() => {
            if (!playing && year >= to) onYear(from);
            if (year >= to) at.current = from;
            setPlaying(!playing);
          }}
          className="press flex h-13 w-13 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-strong"
        >
          {playing ? <PauseIcon size={24} /> : <RunIcon size={24} />}
        </button>
        <p className="text-[42px] leading-none font-semibold tracking-tighter tabular-nums md:text-[54px]">{year}</p>
        <div className="min-w-0 flex-1 text-[15px] leading-snug" aria-live={playing ? "off" : "polite"}>
          <p className="text-muted">
            {here} {here === 1 ? "person" : "people"}
          </p>
          <p key={news} className="line-clamp-2 font-medium [animation:fade_300ms]">
            {news}
          </p>
        </div>
        <CloseButton label="Back to today" onClick={onClose} className="self-start" />
      </div>
      <div className="relative mt-4 h-14 touch-none has-focus-visible:rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-accent">
        <div aria-hidden="true" className="absolute inset-x-2.5 top-0 bottom-5">
          {ticks.map((y) => {
            const near = Math.exp(-(((y - year) / (span * 0.05)) ** 2));
            const born = Array.from({ length: every }, (_, i) => births.get(y + i)?.length ?? 0).reduce((a, b) => a + b, 0);
            return (
              <span
                key={y}
                className={`absolute bottom-0 h-full w-[2px] origin-bottom -translate-x-1/2 rounded-full transition-transform duration-200 ${born ? "bg-accent" : y <= year ? "bg-ink-2" : "bg-line-strong"}`}
                style={{ left: pos(y), transform: `translateX(-50%) scaleY(${Math.min(1, (born ? 0.42 : 0.16) + near * 0.56)})` }}
              />
            );
          })}
          <span className="absolute -inset-y-1 w-[3px] -translate-x-1/2 rounded-full bg-ink" style={{ left: pos(year) }} />
        </div>
        <div aria-hidden="true" className="absolute inset-x-2.5 bottom-0 flex justify-between text-[13px] text-muted tabular-nums">
          <span>{from}</span>
          <span className="max-sm:hidden">{guessed ? "Missing birth years are estimated from close relatives" : ""}</span>
          <span>Today</span>
        </div>
        <input
          type="range"
          min={from}
          max={to}
          value={year}
          aria-label="Year"
          onPointerDown={() => setPlaying(false)}
          onChange={(e) => {
            setPlaying(false);
            onYear(Number(e.target.value));
          }}
          className="scrub absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
    </div>
  );
}
