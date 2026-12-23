"use client";
/* eslint-disable @next/next/no-img-element */

import { memo, useEffect, useRef } from "react";
import { Bird } from "@/components/Bird";
import { birdFor } from "@/lib/birds";
import { CARD_H, CARD_W, PERCH, type Layout, type Limb } from "@/lib/tree-layout";
import type { CanvasPerson } from "./TreeCanvas";

const BIRD = 88;

/** Down from the couple, across, then down behind the child's bird to its perch. */
function limbPath({ from: [x0, y0], to: [x1, y1] }: Limb) {
  const top = y1 - PERCH;
  const start = Math.max(y0, top - 78);
  if (Math.abs(x1 - x0) < 2) return `M${x0} ${y0}C${x0 + 9} ${(y0 * 2 + y1) / 3} ${x0 - 9} ${(y0 + y1 * 2) / 3} ${x1} ${y1}`;
  return `M${x0} ${y0}L${x0} ${start}C${x0} ${start + 52} ${x1} ${top - 40} ${x1} ${top + 14}L${x1} ${y1}`;
}

const perchPath = (x0: number, x1: number, y: number) =>
  `M${x0} ${y + 2}C${x0 + (x1 - x0) * 0.3} ${y - 3} ${x0 + (x1 - x0) * 0.7} ${y + 5} ${x1} ${y}`;

function Wood({ d, w, delay }: { d: string; w: number; delay: number }) {
  return (
    <g style={{ "--land": `${delay}ms` } as React.CSSProperties} strokeLinecap="round" strokeLinejoin="round">
      <path className="limb" pathLength={1} d={d} stroke="#5f3b26" strokeWidth={w + 3} />
      <path className="limb" pathLength={1} d={d} stroke="#94623f" strokeWidth={w} />
      <path
        className="limb"
        pathLength={1}
        d={d}
        stroke="#c08a5c"
        strokeWidth={w * 0.28}
        transform={`translate(${-w * 0.14} ${-w * 0.2})`}
      />
    </g>
  );
}

const LEAF = "M0 0C4 -10 17 -13 26 -6C20 5 8 8 0 0Z";
const GREENS = ["#2f9e5b", "#46b86a", "#6fcf6d", "#238a50"];

function Leaves({ x, y, seed, delay }: { x: number; y: number; seed: number; delay: number }) {
  const spots: [number, number, number][] = [
    [-66, 3, 158],
    [-56, 4, 118],
    [64, 1, -14],
    [52, 4, 58],
    [-40, 6, 72],
  ];
  return (
    <g style={{ "--land": `${delay}ms` } as React.CSSProperties}>
      {spots.map(([dx, dy, a], i) =>
        i === 4 && seed % 2 ? null : (
          <g
            key={i}
            transform={`translate(${x + dx} ${y + dy}) rotate(${a + ((seed >> i) % 5) * 7 - 14}) scale(${0.8 + ((seed >> (i + 2)) % 4) * 0.14})`}
          >
            <path className="leaf" d={LEAF} fill={GREENS[(seed + i) % GREENS.length]} />
          </g>
        ),
      )}
    </g>
  );
}

const Blossom = ({ x, y }: { x: number; y: number }) => (
  <g transform={`translate(${x} ${y})`}>
    {[0, 72, 144, 216, 288].map((a) => (
      <ellipse key={a} cy="-8" rx="6" ry="7.5" fill="#ffabc9" stroke="#f07ba6" strokeWidth="1.5" transform={`rotate(${a})`} />
    ))}
    <circle r="5" fill="#ffc93c" />
  </g>
);

export interface Trail {
  ids: string[];
  /** Played again for each new pair. */
  key: string;
}

interface Props {
  layout: Layout;
  /** "left,top,right,bottom" of the part worth drawing, or null for all of it. */
  windowKey: string | null;
  byId: Map<string, CanvasPerson>;
  partnerOf: (id: string) => string | undefined;
  focus: string | null;
  selected: string | null;
  linked: Set<string>;
  trail: Trail | null;
  arrived: boolean;
  hatching: string | null;
  meId: string | null;
  onPick: (id: string) => void;
  onRefocus: (id: string) => void;
  onArrive: () => void;
}

/** Everything that pans and zooms. Kept apart (and memoised) so dragging never redraws the birds. */
export const TreeWorld = memo(function TreeWorld(p: Props) {
  const { layout, byId, partnerOf, focus, selected, linked, trail, arrived, hatching, meId } = p;
  const [left, top, right, bottom] = p.windowKey?.split(",").map(Number) ?? [-Infinity, -Infinity, Infinity, Infinity];
  const near = (x0: number, y0: number, x1: number, y1: number) =>
    Math.max(x0, x1) > left && Math.min(x0, x1) < right && Math.max(y0, y1) > top && Math.min(y0, y1) < bottom;
  const limbNear = (l: Limb) => near(l.from[0], l.from[1], l.to[0], l.to[1]);
  const at = new Map(layout.nodes.map((n) => [n.id, n]));
  const shown = layout.nodes.map((n, i) => [n, i] as const).filter(([n]) => near(n.x, n.y, n.x + CARD_W, n.y + CARD_H));
  const rowOf = (y: number) => Math.max(0, Math.round(y / 214));
  const wood = (y: number) => Math.max(7, 14 - rowOf(y) * 1.7);
  const landing = (y: number, x: number) => rowOf(y) * 170 + Math.min(260, (x / Math.max(1, layout.width)) * 260);
  // Idle movement is only for trees small enough that it costs nothing to notice.
  const lively = layout.nodes.length <= 80;
  const onTrail = trail ? new Set(trail.ids) : null;
  const lookAt = selected ? at.get(selected) : undefined;
  const end = trail?.ids.at(-1);

  return (
    <div className={lively ? "lands blinks" : ""}>
      <svg
        width={layout.width}
        height={layout.height}
        className="pointer-events-none absolute inset-0 overflow-visible"
        fill="none"
        aria-hidden="true"
      >
        {layout.links.filter(limbNear).map((l, i) => (
          <g key={i}>
            <path d={limbPath(l)} stroke="#1f7a45" strokeWidth="5" strokeLinecap="round" />
            <path d={limbPath(l)} stroke="#7edb84" strokeWidth="5" strokeLinecap="round" strokeDasharray="1 17" />
          </g>
        ))}
        {layout.limbs.filter(limbNear).map((l, i) => (
          <Wood key={i} d={limbPath(l)} w={wood(l.from[1]) - 2} delay={landing(l.from[1], l.to[0])} />
        ))}
        {layout.perches.filter(limbNear).map((l, i) => (
          <Wood key={i} d={perchPath(l.from[0], l.to[0], l.from[1])} w={wood(l.from[1])} delay={landing(l.from[1], l.from[0])} />
        ))}
        {shown.map(([n, i]) => (
          <g key={n.id}>
            <Wood d={perchPath(n.x + 16, n.x + CARD_W - 16, n.y + PERCH)} w={wood(n.y)} delay={landing(n.y, n.x)} />
            <Leaves x={n.x + CARD_W / 2} y={n.y + PERCH} seed={(i * 7 + Math.round(n.x)) % 97} delay={landing(n.y, n.x)} />
          </g>
        ))}
        {trail && <TrailLine ids={trail.ids} layout={layout} at={at} />}
        {layout.dots
          .filter(([x, y]) => near(x, y, x, y))
          .map(([x, y], i) => (
            <Blossom key={i} x={x} y={y} />
          ))}
      </svg>

      {shown.map(([n, i]) => {
        const person = byId.get(n.id);
        if (!person) return null;
        const isSel = n.id === selected;
        const isFocus = n.id === focus;
        const dim = onTrail ? !onTrail.has(n.id) : !!selected && !linked.has(n.id);
        const partner = at.get(partnerOf(n.id) ?? "");
        // Birds look at whoever is picked; otherwise at their partner.
        const target = lookAt && !isSel ? lookAt : partner;
        const flip = target ? target.x < n.x : i % 2 === 1;
        const look = birdFor(person.name);
        const cheering = isSel || (arrived && n.id === end);
        return (
          <button
            key={n.id}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              p.onPick(n.id);
            }}
            onDoubleClick={() => p.onRefocus(n.id)}
            aria-label={`${person.name}${person.label ? `, ${person.label}` : ""}${n.id === meId ? ", you" : ""}${isFocus ? ", focus person" : ""}`}
            aria-pressed={isSel}
            className={`hop-on-hover group absolute cursor-pointer rounded-3xl text-center  ${!dim ? "" : lively ? "[filter:grayscale(.8)_brightness(1.12)_opacity(.8)]" : "opacity-40"}`}
            style={
              {
                left: n.x,
                top: n.y,
                width: CARD_W,
                height: CARD_H,
                "--land": `${landing(n.y, n.x) + 260}ms`,
                "--blink": `${-((i * 1.37) % 5)}s`,
              } as React.CSSProperties
            }
          >
            {isSel && (
              <span
                className="absolute left-1/2 rounded-full bg-sun/55"
                style={{ width: 104, height: 104, top: PERCH - 98, marginLeft: -52 }}
              />
            )}
            <span
              className="perched absolute left-1/2 block"
              style={{ width: BIRD, height: BIRD, marginLeft: -BIRD / 2, top: PERCH - BIRD + 2 }}
            >
              {hatching === n.id ? (
                <Hatchling person={person} />
              ) : (
                <span key={cheering ? "cheer" : "rest"} className={`hop-target block origin-bottom ${cheering ? "hops" : ""}`}>
                  {person.photoUrl ? (
                    <span className="relative block h-[88px] w-[88px]">
                      <img
                        src={person.photoUrl}
                        alt=""
                        draggable={false}
                        className="h-[84px] w-[84px] rounded-full border-4 border-white object-cover"
                        style={{ boxShadow: `0 0 0 4px ${look.body}` }}
                      />
                      <span className="absolute -right-3 -bottom-0.5">
                        <Bird name={person.name} size={38} flip={flip} plain={!person.isLiving} />
                      </span>
                    </span>
                  ) : (
                    <Bird name={person.name} size={BIRD} flip={flip} plain={!person.isLiving} />
                  )}
                </span>
              )}
            </span>
            <span
              className={`absolute left-1/2 block w-max max-w-full -translate-x-1/2 rounded-2xl px-3 py-1 leading-tight shadow-[0_3px_0_rgba(20,40,30,0.18)] transition-colors ${
                isSel || (onTrail && !dim) ? "bg-sun" : "bg-white"
              }`}
              style={{ top: PERCH + 9 }}
            >
              <span className="block truncate text-[15px] font-extrabold text-ink">{person.name}</span>
              <span className="block truncate text-xs font-bold text-ink-2">
                {n.id === meId ? "You · " : ""}
                {person.label || "No dates yet"}
              </span>
            </span>
          </button>
        );
      })}
      {trail && !arrived && <Flyer trail={trail} at={at} byId={byId} onArrive={p.onArrive} />}
      {arrived && end && at.get(end) && <Feathers key={trail!.key} x={at.get(end)!.x + CARD_W / 2} y={at.get(end)!.y + 40} />}
      {hatching && at.get(hatching) && <Feathers x={at.get(hatching)!.x + CARD_W / 2} y={at.get(hatching)!.y + 40} delay={2000} />}
    </div>
  );
});

type Spots = Map<string, { x: number; y: number }>;

/** The lit-up route between two people, drawn over the branches that really join them. */
function TrailLine({ ids, layout, at }: { ids: string[]; layout: Layout; at: Spots }) {
  const paths = ids.slice(1).flatMap((id, i) => {
    const a = at.get(ids[i]);
    const b = at.get(id);
    if (!a || !b) return [];
    const [up, down] = a.y <= b.y ? [a, b] : [b, a];
    const u: [number, number] = [up.x + CARD_W / 2, up.y + PERCH];
    const d: [number, number] = [down.x + CARD_W / 2, down.y + PERCH];
    if (up.y === down.y) return [`M${u[0]} ${u[1]}L${d[0]} ${d[1]}`];
    const limb = [...layout.limbs, ...layout.links]
      .filter((l) => l.to[0] === d[0] && l.to[1] === d[1])
      .sort((p, q) => Math.abs(p.from[0] - u[0]) - Math.abs(q.from[0] - u[0]))[0] ?? { from: u, to: d };
    return [`M${u[0]} ${u[1]}L${limb.from[0]} ${limb.from[1]}`, limbPath(limb)];
  });
  return (
    <g strokeLinecap="round" strokeLinejoin="round">
      {paths.map((d, i) => (
        <path key={`g${i}`} d={d} stroke="#ffc93c" strokeWidth="15" />
      ))}
      {paths.map((d, i) => (
        <path key={`d${i}`} d={d} stroke="#fff" strokeWidth="5" strokeDasharray="1 21" className="[animation:march_1.4s_linear_infinite]" />
      ))}
    </g>
  );
}

/** The first person's bird, flying from relative to relative along the trail. */
function Flyer({ trail, at, byId, onArrive }: { trail: Trail; at: Spots; byId: Map<string, CanvasPerson>; onArrive: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    const stops = trail.ids.map((id) => at.get(id)).filter((s): s is { x: number; y: number } => !!s);
    if (!el || stops.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onArrive();
      return;
    }
    const frames: Keyframe[] = [];
    const spot = (s: { x: number; y: number }, lift: number, way: number, tilt: number) => ({
      transform: `translate(${s.x + CARD_W / 2 - 38}px, ${s.y + PERCH - 76 - lift}px) scaleX(${way}) rotate(${tilt}deg)`,
    });
    let way = 1;
    stops.forEach((s, i) => {
      const next = stops[i + 1];
      if (next && next.x !== s.x) way = next.x > s.x ? 1 : -1;
      frames.push({ ...spot(s, 0, way, 0), easing: "ease-in" });
      if (next) frames.push({ ...spot({ x: (s.x + next.x) / 2, y: (s.y + next.y) / 2 }, 54, way, -10), easing: "ease-out" });
    });
    const run = el.animate(frames, { duration: Math.min(4200, 750 * (stops.length - 1) + 200), delay: 450, fill: "both" });
    run.onfinish = onArrive;
    return () => run.cancel();
    // Only a new pair of people starts a new flight.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trail.key]);
  const first = byId.get(trail.ids[0]);
  return (
    <div ref={ref} className="flaps pointer-events-none absolute top-0 left-0 z-10" aria-hidden="true">
      {first && <Bird name={first.name} size={76} plain={!first.isLiving} />}
    </div>
  );
}

const PLUMES = ["#ff8a68", "#ffc93c", "#8fd6ff", "#ffabc9", "#7fd88a", "#c9b0f5"];
function Feathers({ x, y, delay = 0 }: { x: number; y: number; delay?: number }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute z-10" style={{ left: x, top: y }}>
      {Array.from({ length: 18 }, (_, i) => {
        const a = (i / 18) * Math.PI * 2;
        const r = 90 + (i % 4) * 26;
        return (
          <svg
            key={i}
            viewBox="0 0 30 14"
            width={30}
            className="absolute"
            style={
              {
                "--dx": `${Math.cos(a) * r}px`,
                "--dy": `${Math.sin(a) * r * 0.8 - 40}px`,
                "--r": `${(i % 2 ? 1 : -1) * (200 + i * 14)}deg`,
                animation: `feather 1900ms ease-out ${delay + (i % 5) * 40}ms both`,
              } as React.CSSProperties
            }
          >
            <path d="M1 7C8 -1 22 -1 29 7C22 14 8 14 1 7Z" fill={PLUMES[i % PLUMES.length]} />
            <path d="M1 7H24" stroke="#fff" strokeOpacity=".7" strokeWidth="1.5" />
          </svg>
        );
      })}
    </div>
  );
}

/** Someone just added: an egg that rocks, cracks and opens. */
function Hatchling({ person }: { person: CanvasPerson }) {
  const look = birdFor(person.name);
  const shell = "M44 116C20 116 12 92 14 74C17 46 32 26 44 26C56 26 71 46 74 74C76 92 68 116 44 116Z";
  return (
    <span className="relative block h-[88px] w-[88px]">
      <span className="absolute inset-0 origin-bottom [animation:sprout_420ms_var(--ease-spring)_2000ms_both]">
        <Bird name={person.name} size={BIRD} plain={!person.isLiving} />
      </span>
      <span className="absolute inset-0 origin-bottom [animation:wobble-egg_1300ms_ease-in-out_650ms_both]">
        {(["left", "right"] as const).map((side) => (
          <svg
            key={side}
            viewBox="-6 24 100 94"
            className="absolute inset-0"
            style={{
              clipPath:
                side === "left"
                  ? "polygon(0 0,50% 0,43% 22%,57% 42%,43% 62%,54% 80%,48% 100%,0 100%)"
                  : "polygon(50% 0,100% 0,100% 100%,48% 100%,54% 80%,43% 62%,57% 42%,43% 22%)",
              animation: `shell-${side} 520ms ease-in 1980ms both`,
            }}
          >
            <path d={shell} fill={look.tint} />
            <path d="M44 116C20 116 12 92 14 74C17 46 32 26 44 26C32 40 26 60 26 78C26 96 32 110 44 116Z" fill={look.field} />
            <g fill={look.body} opacity=".7">
              <circle cx="52" cy="50" r="5" />
              <circle cx="36" cy="66" r="4" />
              <circle cx="58" cy="78" r="6" />
              <circle cx="40" cy="94" r="5" />
            </g>
          </svg>
        ))}
      </span>
    </span>
  );
}
