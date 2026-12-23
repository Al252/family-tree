"use client";

import { useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";

export interface Life {
  id: string;
  name: string;
  photoUrl: string | null;
  relation: string;
  born: number;
  /** The year their bar ends: their death, or null while living. */
  died: number | null;
  /** Died, but nobody knows when. */
  unsure?: boolean;
}

/** One person's years against those of their closest family. Slide across to see how old everyone was. */
export function LifeLine({ me, family, moments, thisYear }: { me: Life; family: Life[]; moments: { year: number; text: string }[]; thisYear: number }) {
  const from = me.born;
  const to = Math.max(from + 1, me.died ?? thisYear);
  const [year, setYear] = useState(() => {
    // Start somewhere telling: the first child, or the middle.
    const child = family.filter((f) => f.relation === "Child" && f.born > from && f.born < to).map((f) => f.born);
    return child.length ? Math.min(...child) : Math.round((from + to) / 2);
  });
  const box = useRef<HTMLDivElement>(null);
  const first = me.name.split(" ")[0];
  const at = (y: number) => ((Math.min(Math.max(y, from), to) - from) / (to - from)) * 100;
  const aim = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    setYear(Math.round(from + Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (to - from)));
  };
  const age = (l: Life) => {
    if (year < l.born) return `Born ${l.born}`;
    if (l.died !== null && year > l.died) return `Died ${l.died}`;
    const n = year - l.born;
    if (l.unsure && n > 80) return "";
    return n === 0 ? "Newborn" : `Age ${n}`;
  };
  const near = moments.filter((m) => m.year === year).map((m) => m.text);
  const mine = year - from;

  return (
    <section className="card overflow-hidden p-5 md:p-8" aria-labelledby="life-h">
      <h2 id="life-h" className="sr-only">
        {first}’s life in years
      </h2>
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-[44px] leading-none font-semibold tracking-tighter tabular-nums md:text-[64px]">{year}</p>
        <p className="text-right text-[17px] leading-snug" aria-live="polite">
          <span className="block font-semibold">
            {mine === 0 ? `${first} is born` : me.died === year ? `${first} dies, aged about ${mine}` : `${first} is about ${mine}`}
          </span>
          <span className="block min-h-6 text-[15px] text-muted">{near.join(", ")}</span>
        </p>
      </div>
      <div
        ref={box}
        onPointerMove={(e) => (e.pointerType === "mouse" || e.buttons) && aim(e)}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          aim(e);
        }}
        className="relative mt-6 cursor-ew-resize touch-pan-y select-none has-focus-visible:outline-2 has-focus-visible:outline-offset-8 has-focus-visible:outline-accent"
      >
        <input type="range" min={from} max={to} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Year" className="sr-only" />
        <div className="relative h-9">
          <span className="absolute inset-0 rounded-full bg-fill" />
          <span className="absolute inset-y-0 left-0 rounded-full bg-accent" style={{ width: `${at(year)}%`, minWidth: 36 }} />
          {moments.map((m, i) => (
            <span key={i} className={`absolute top-1/2 h-2 w-2 -translate-1/2 rounded-full ${m.year <= year ? "bg-on-accent" : "bg-muted"}`} style={{ left: `clamp(14px, ${at(m.year)}%, calc(100% - 14px))` }} />
          ))}
        </div>
        <ul className="mt-5 flex flex-col gap-4">
          {family.map((f) => {
            const here = year >= f.born && (f.died === null || year <= f.died);
            const start = at(f.born);
            const end = at(f.died ?? to);
            return (
              <li key={f.id} className={`transition-opacity duration-300 ${here ? "" : "opacity-45"}`}>
                <div className="flex items-center gap-2.5 text-[15px]">
                  <Avatar name={f.name} photoUrl={f.photoUrl} size={28} />
                  <span className="min-w-0 truncate font-medium">{f.name}</span>
                  <span className="text-muted max-sm:hidden">{f.relation}</span>
                  <span className="ml-auto shrink-0 tabular-nums">{age(f)}</span>
                </div>
                <div className="relative mt-2 h-1.5 rounded-full bg-fill">
                  <span className="absolute inset-y-0 rounded-full bg-line-strong" style={{ left: `${start}%`, width: `${Math.max(1, end - start)}%` }} />
                  {year > f.born && <span className="absolute inset-y-0 rounded-full bg-accent" style={{ left: `${start}%`, width: `${Math.max(1, Math.min(at(year), end) - start)}%` }} />}
                </div>
              </li>
            );
          })}
        </ul>
        <span aria-hidden="true" className="pointer-events-none absolute -inset-y-2 w-[2.5px] -translate-x-1/2 rounded-full bg-ink" style={{ left: `${at(year)}%` }} />
      </div>
      <div className="mt-3 flex justify-between text-[13px] text-muted tabular-nums">
        <span>{from}</span>
        <span>{me.died ?? "Today"}</span>
      </div>
    </section>
  );
}
