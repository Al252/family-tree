"use client";

import { memo, useMemo } from "react";
import { Avatar } from "@/components/Avatar";
import type { Lifetime } from "@/lib/lifetimes";
import { CARD_W, FACE, PERCH, ROW, corners, roundPath, type Layout, type Limb } from "@/lib/tree-layout";
import type { CanvasPerson } from "./TreeCanvas";

export interface Trace {
  points: [number, number][];
  /** Who the light passes, and when (0 to 1). */
  reached: Map<string, number>;
  /** Seconds from one end to the other. */
  run: number;
}

type Moment = "before" | "here" | "after";

/** The people and the lines between them. Memoised: dragging and zooming move its parent, never this. */
export const TreeWorld = memo(function TreeWorld({
  layout,
  windowKey,
  byId,
  partnersOf,
  lives,
  year,
  selected,
  lit,
  trace,
  arrived,
  meId,
  onPick,
  onRefocus,
}: {
  layout: Layout;
  /** "left,top,right,bottom" of the part to draw, or null for all of it. */
  windowKey: string | null;
  byId: Map<string, CanvasPerson>;
  partnersOf: (familyId: string) => string[];
  lives: Map<string, Lifetime>;
  /** Set while the tree is being moved through time. */
  year: number | null;
  selected: string | null;
  /** Everyone to keep bright; the rest step back. Null keeps everyone bright. */
  lit: Set<string> | null;
  trace: Trace | null;
  /** Someone who was just added. */
  arrived: string | null;
  meId: string | null;
  onPick: (id: string) => void;
  onRefocus: (id: string) => void;
}) {
  const near = useMemo(() => {
    if (!windowKey) return null;
    const [l, t, r, b] = windowKey.split(",").map(Number);
    return (x0: number, y0: number, x1: number, y1: number) => x1 > l && x0 < r && y1 > t && y0 < b;
  }, [windowKey]);

  const moment = (id: string): Moment => {
    if (year === null) return "here";
    const l = lives.get(id);
    if (l?.born && l.born > year) return "before";
    return l?.died && l.died < year ? "after" : "here";
  };
  const shown = (l: Limb) =>
    near ? near(Math.min(l.from[0], l.to[0]), Math.min(l.from[1], l.to[1]), Math.max(l.from[0], l.to[0]), Math.max(l.from[1], l.to[1])) : true;

  const line = (l: Limb, kind: "limb" | "perch" | "link") => {
    const parents = l.sibling ? [l.sibling] : partnersOf(l.family);
    const child = l.child;
    const on = child ? !!lit?.has(child) && parents.some((p) => lit.has(p)) : !!lit && parents.every((p) => lit.has(p));
    let hidden = false;
    if (year !== null) {
      if (child) hidden = moment(child) === "before" || parents.every((p) => moment(p) === "before");
      else {
        // Without a wedding date, a couple is joined from about when both are grown up.
        const grown = Math.max(...parents.map((p) => lives.get(p)?.born ?? -Infinity)) + 20;
        hidden = year < grown;
      }
    }
    const d = roundPath(kind === "perch" ? [l.from, l.to] : corners(l, kind === "link" ? 16 : 30));
    return (
      <path
        key={`${kind}:${l.family}:${child ?? l.to.join()}`}
        d={d}
        pathLength={kind === "link" ? undefined : 1}
        strokeDasharray={kind === "link" ? "2 7" : undefined}
        strokeLinecap="round"
        className={`line ${kind === "link" ? "link" : ""}`}
        data-on={(on && !trace) || undefined}
        data-dim={(lit && !on) || undefined}
        data-hidden={hidden || undefined}
        style={{ d: `path("${d}")`, "--wait": `${Math.round((l.from[1] / ROW) * 170 + 160)}ms` } as React.CSSProperties}
      />
    );
  };

  const path = trace ? roundPath(trace.points) : null;
  return (
    <>
      <svg width={layout.width} height={layout.height} aria-hidden="true" className="absolute inset-0 overflow-visible">
        {layout.links.filter(shown).map((l) => line(l, "link"))}
        {layout.limbs.filter(shown).map((l) => line(l, "limb"))}
        {layout.perches.filter(shown).map((l) => line(l, "perch"))}
        {path && (
          <g key={path} style={{ "--run": `${trace!.run}s` } as React.CSSProperties}>
            <path d={path} pathLength={1} className="trace" strokeWidth={14} opacity={0.16} />
            <path d={path} pathLength={1} className="trace" strokeWidth={4.5} />
          </g>
        )}
      </svg>
      {layout.nodes
        .filter((n) => !near || near(n.x, n.y, n.x + CARD_W, n.y + CARD_W))
        .map((n) => (
          <Node
            key={n.id}
            person={byId.get(n.id)!}
            x={n.x}
            y={n.y}
            wait={Math.round((n.y / ROW) * 170 + (n.x / (layout.width || 1)) * 160)}
            selected={selected === n.id}
            dim={!!lit && !lit.has(n.id)}
            moment={moment(n.id)}
            pulse={arrived === n.id ? 500 : trace?.reached.has(n.id) ? Math.round(trace.reached.get(n.id)! * trace.run * 1000) : null}
            fresh={arrived === n.id}
            me={meId === n.id}
            onPick={onPick}
            onRefocus={onRefocus}
          />
        ))}
      {path && (
        <span
          key={`spark${path}`}
          aria-hidden="true"
          className="spark absolute top-0 left-0 h-5 w-5 rounded-full bg-white shadow-[0_0_0_4px_var(--color-accent),0_0_34px_10px_color-mix(in_srgb,var(--color-accent)_55%,transparent)]"
          style={{ offsetPath: `path("${path}")`, "--run": `${trace!.run}s` } as React.CSSProperties}
        />
      )}
    </>
  );
});

const Node = memo(function Node({
  person: p,
  x,
  y,
  wait,
  selected,
  dim,
  moment,
  pulse,
  fresh,
  me,
  onPick,
  onRefocus,
}: {
  person: CanvasPerson;
  x: number;
  y: number;
  wait: number;
  selected: boolean;
  dim: boolean;
  moment: Moment;
  /** Milliseconds until a ring goes out from them, or null for none. */
  pulse: number | null;
  fresh: boolean;
  me: boolean;
  onPick: (id: string) => void;
  onRefocus: (id: string) => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${p.name}${p.label ? `, ${p.label}` : ""}${me ? ", you" : ""}`}
      aria-pressed={selected}
      tabIndex={moment === "before" ? -1 : undefined}
      onClick={() => onPick(p.id)}
      onDoubleClick={() => onRefocus(p.id)}
      data-person={p.id}
      data-on={selected || undefined}
      data-dim={dim || undefined}
      data-traced={(pulse !== null && !fresh) || undefined}
      data-time={moment === "here" ? undefined : moment}
      className="node absolute top-0 left-0 flex cursor-pointer flex-col items-center text-center outline-none focus-visible:[&_.face]:outline-3 focus-visible:[&_.face]:outline-offset-6 focus-visible:[&_.face]:outline-accent"
      style={{ width: CARD_W, transform: `translate(${x}px, ${y}px)`, "--wait": `${wait}ms` } as React.CSSProperties}
    >
      <span className={`pose flex flex-col items-center ${fresh ? "[animation:arrive_900ms_var(--ease-spring)_400ms_backwards]" : ""}`}>
        <span className="relative rounded-full" style={{ width: FACE, height: FACE }}>
          {pulse !== null && (
            <span className="ring absolute inset-0 rounded-full border-[5px] border-accent" style={{ "--wait": `${pulse}ms` } as React.CSSProperties} />
          )}
          <span className="face block rounded-full">
            <Avatar name={p.name} photoUrl={p.photoUrl} size={PERCH * 2} />
          </span>
          {me && (
            <span className="tag absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full bg-accent px-2.5 py-0.5 text-[13px] leading-tight font-semibold text-on-accent ring-3 ring-ground">
              You
            </span>
          )}
        </span>
        <span className="words mt-2.5 block" style={{ width: CARD_W }}>
          <span className="full block">
            <span className="who line-clamp-2 leading-[1.2] font-semibold tracking-tight">{p.name}</span>
            {p.label && <span className="years mt-0.5 block leading-tight text-muted">{p.label}</span>}
          </span>
          <span className="short truncate text-[30px] leading-tight font-semibold tracking-tight">{p.name.split(" ")[0]}</span>
        </span>
      </span>
    </button>
  );
});
