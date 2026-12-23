"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloseIcon, FitIcon, MinusIcon, PaletteIcon, PathIcon, PlusIcon, TimeIcon } from "@/components/icons";
import { Segmented } from "@/components/Segmented";
import { GO_TO } from "@/components/Spotlight";
import { Camera, type View } from "@/lib/camera";
import { kinPath } from "@/lib/kinship";
import { lifetimes } from "@/lib/lifetimes";
import { Backdrop } from "@/lib/backdrop";
import { useLook } from "@/lib/look-store";
import { CARD_H, CARD_W, FamilyGraph, layoutTree, tracePath, type TreeFamily, type TreePerson, type TreeView } from "@/lib/tree-layout";
import { PersonPanel } from "./PersonPanel";
import { RelatedCard } from "./RelatedCard";
import { LookPicker } from "@/components/LookPicker";
import { TimeBar } from "./TimeBar";
import { TreeWorld, type Trace } from "./TreeWorld";

export type CanvasPerson = TreePerson & {
  birthPlace: string | null;
  birthText: string | null;
  birthYear: number | null;
  deathYear: number | null;
};

interface Props {
  people: CanvasPerson[];
  families: TreeFamily[];
  initialFocus: string | null;
  initialView: TreeView;
  initialSelected: string | null;
  initialDepth: number;
  defaultFocus: string;
  familyName: string;
  /** The person this account is linked to, for "How are we related?". */
  meId: string | null;
  /** Someone who was just added, to welcome on arrival. */
  arrived: string | null;
  thisYear: number;
  /** Viewers see no add or edit controls. */
  canEdit?: boolean;
}

const VIEWS: { id: TreeView; label: string }[] = [
  { id: "everyone", label: "Everyone" },
  { id: "hourglass", label: "Hourglass" },
  { id: "ancestors", label: "Ancestors" },
  { id: "descendants", label: "Descendants" },
];

const MIN_K = 0.15;
const MAX_K = 2;
const WIDE = 1024;
type Cover = "none" | "person" | "card" | "time";

/** Zooming out, names first grow to stay readable, then shorten to a first name, then leave only faces. */
const zoomLevel = (k: number) => (k < 0.36 ? "far" : k < 0.66 ? "mid" : k < 0.95 ? "wide" : "near");

export function TreeCanvas({
  people,
  families,
  initialFocus,
  initialView,
  initialSelected,
  initialDepth,
  defaultFocus,
  familyName,
  meId,
  arrived,
  thisYear,
  canEdit = true,
}: Props) {
  const graph = useMemo(() => new FamilyGraph(people, families), [people, families]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const lives = useMemo(() => lifetimes(graph, people, thisYear), [graph, people, thisYear]);
  const partnersOf = useMemo(() => {
    const map = new Map(families.map((f) => [f.id, [f.partner1Id, f.partner2Id].filter((p): p is string => !!p)]));
    return (id: string) => map.get(id) ?? [];
  }, [families]);

  const [view, setView] = useState<TreeView>(initialView);
  const [focus, setFocus] = useState<string>(initialFocus ?? initialSelected ?? defaultFocus);
  const [depth, setDepth] = useState(initialDepth);
  const [selected, setSelected] = useState<string | null>(initialSelected);
  // "How are we related?": from one person, to another once picked.
  const [link, setLink] = useState<{ from: string; to: string | null } | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [styling, setStyling] = useState(false);
  const pattern = useLook()?.look.pattern;

  const layout = useMemo(
    () => layoutTree(graph, focus, { view, generationsUp: depth, generationsDown: depth }),
    [graph, focus, view, depth],
  );
  const placed = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);

  const chain = useMemo(() => (link?.to ? kinPath(graph, link.from, link.to) : null), [graph, link]);
  const trace = useMemo<Trace | null>(() => {
    const t = chain && tracePath(graph, layout, chain);
    if (!t) return null;
    return { points: t.points, reached: new Map(chain.map((id, i) => [id, t.reached[i]])), run: Math.min(3, 0.9 + chain.length * 0.3) };
  }, [chain, graph, layout]);

  // Whoever is selected keeps the people they come from, and those who come from them, bright.
  const lit = useMemo(() => {
    if (chain) return new Set(chain);
    if (!selected || link || year !== null) return null;
    const out = new Set([selected, ...graph.partners(selected)]);
    const walk = (id: string, next: (id: string) => string[]) => {
      for (const n of next(id)) {
        if (out.has(n)) continue;
        out.add(n);
        walk(n, next);
      }
    };
    walk(selected, (id) => graph.parents(id));
    walk(selected, (id) => graph.children(id));
    return out;
  }, [chain, selected, link, year, graph]);

  // ---- Camera ----
  const viewport = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const camera = useRef<Camera | null>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const lamp = useRef<HTMLDivElement>(null);
  const backdrop = useRef<Backdrop | null>(null);
  const [windowKey, setWindowKey] = useState<string | null>(null);
  const big = layout.nodes.length > 80;
  const isBig = useRef(big);

  useEffect(() => {
    const el = viewport.current!;
    let frame = 0;
    let last = 0;
    const behind = new Backdrop(paper.current!, lamp.current!);
    backdrop.current = behind;
    const draw = (v: View) => {
      const { x, y, k } = v;
      behind.follow(v, el.clientWidth, el.clientHeight);
      const w = world.current;
      if (!w) return;
      w.style.transform = `translate3d(${x}px, ${y}px, 0) scale(${k})`;
      const zoom = zoomLevel(k);
      if (w.dataset.zoom !== zoom) w.dataset.zoom = zoom;
      if (!isBig.current) return;
      // Big trees only draw what is on or near the screen, in steps, so most drags redraw nothing.
      const step = Math.max(400, el.clientWidth / k / 2);
      const left = Math.floor(-x / k / step - 1) * step;
      const top = Math.floor(-y / k / step - 1) * step;
      setWindowKey(
        [left, top, left + Math.ceil(el.clientWidth / k / step + 3) * step, top + Math.ceil(el.clientHeight / k / step + 3) * step].map(Math.round).join(),
      );
    };
    const loop = (now: number) => {
      const more = cam.tick(last ? (now - last) / 1000 : 1 / 60);
      last = now;
      frame = more ? requestAnimationFrame(loop) : 0;
    };
    const cam = new Camera(draw, () => {
      if (frame) return;
      last = 0;
      frame = requestAnimationFrame(loop);
    });
    cam.minK = MIN_K;
    cam.maxK = MAX_K;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
    const setCalm = () => (cam.still = behind.still = calm.matches);
    setCalm();
    calm.addEventListener("change", setCalm);
    const fit = () => {
      behind.resize(el.clientWidth, el.clientHeight);
      cam.setSize(el.clientWidth, el.clientHeight);
    };
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    fit();
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const recolour = () => behind.recolour();
    dark.addEventListener("change", recolour);
    const shine = (e: PointerEvent) => e.pointerType === "mouse" && behind.shine(e.clientX, e.clientY);
    window.addEventListener("pointermove", shine);
    camera.current = cam;
    return () => {
      cancelAnimationFrame(frame);
      behind.stop();
      watch.disconnect();
      dark.removeEventListener("change", recolour);
      window.removeEventListener("pointermove", shine);
      calm.removeEventListener("change", setCalm);
    };
  }, []);

  /** The part of the screen left free by the bars, and by the person panel, the related card or the time bar. */
  const room = useCallback((cover: Cover) => {
    const el = viewport.current!;
    const wide = window.innerWidth >= WIDE;
    const phone = window.innerWidth < 768;
    const right = cover === "person" && wide ? 384 : 0;
    const top = 84;
    const dock = phone ? 164 : 96;
    const below = cover === "person" ? (wide ? dock : el.clientHeight * 0.5) : cover === "card" ? (phone ? 390 : 310) : cover === "time" ? (phone ? 270 : 210) : dock;
    return { x: 0, y: top, width: el.clientWidth - right, height: Math.max(150, el.clientHeight - top - below) };
  }, []);

  const flyTo = useCallback(
    (id: string, k: number, cover: Cover = "person") => {
      const node = placed.get(id);
      if (!camera.current || !node) return;
      const r = room(cover);
      camera.current.fly(node.x + CARD_W / 2, node.y + CARD_H / 2, k, r.x + r.width / 2, r.y + r.height / 2);
    },
    [placed, room],
  );

  /** Show a rectangle of the tree as large as fits. */
  const frame = useCallback(
    (box: { x: number; y: number; width: number; height: number }, cover: Cover, gentle = false) => {
      if (!camera.current || !box.width) return;
      const r = room(cover);
      const k = Math.min(MAX_K, Math.max(MIN_K, Math.min(r.width / box.width, r.height / box.height, 1.1)));
      camera.current.fly(box.x + box.width / 2, box.y + box.height / 2, k, r.x + r.width / 2, r.y + r.height / 2, gentle ? 4.5 : undefined);
    },
    [room],
  );
  const whole = useMemo(() => ({ x: 0, y: 0, width: layout.width, height: layout.height }), [layout]);

  // When what is shown changes: all of it if it can be read that way, otherwise centred on the person that matters.
  const started = useRef(false);
  const timeOn = year !== null;
  useEffect(() => {
    const cam = camera.current;
    if (!cam || !layout.width) return;
    isBig.current = big;
    cam.setWorld(layout.width, layout.height);
    backdrop.current?.setWorld(layout.width, layout.height);
    const first = !started.current;
    started.current = true;
    const place = () => {
      if (timeOn) return frame(whole, "time", true);
      if (chain) {
        const spots = chain.map((id) => placed.get(id)).filter((n) => !!n);
        const x = Math.min(...spots.map((n) => n.x)) - 30;
        const y = Math.min(...spots.map((n) => n.y)) - 30;
        const width = Math.max(...spots.map((n) => n.x)) + CARD_W + 30 - x;
        const height = Math.max(...spots.map((n) => n.y)) + CARD_H + 20 - y;
        return frame({ x, y, width, height }, "card", true);
      }
      const cover: Cover = selected ? "person" : "none";
      const r = room(cover);
      const fitK = Math.min(r.width / layout.width, r.height / layout.height, 1);
      const middle = [selected, arrived, view === "everyone" ? meId : focus].find((id) => id && placed.has(id)) ?? layout.nodes[0].id;
      // The whole family is an overview, so accept a smaller scale before giving up on fitting it.
      if (fitK >= (view === "everyone" ? 0.45 : 0.55)) frame(whole, cover);
      else flyTo(middle, Math.max(0.68, Math.min(1, r.width / 900)), cover);
    };
    if (first && !cam.still) {
      // Open a little way back from where it will come to rest.
      cam.still = true;
      place();
      cam.still = false;
      const { x, y, k } = cam.view;
      const [w, h] = [viewport.current!.clientWidth / 2, viewport.current!.clientHeight / 2];
      const target = [(w - x) / k, (h - y) / k] as const;
      cam.jump(target[0], target[1], k * 0.8, w, h);
      cam.fly(target[0], target[1], k, w, h, 4);
      const el = world.current!;
      const done = window.setTimeout(() => delete el.dataset.intro, 2600);
      return () => window.clearTimeout(done);
    }
    place();
    // Selecting someone moves the camera by itself; only a new layout, a new route or time should re-frame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, chain, timeOn]);

  // Keep the URL in step so a refresh or a shared link opens the same view.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", view);
    if (view === "everyone") url.searchParams.delete("focus");
    else url.searchParams.set("focus", focus);
    if (depth !== 3 && view !== "everyone") url.searchParams.set("gen", String(depth));
    else url.searchParams.delete("gen");
    if (selected) url.searchParams.set("selected", selected);
    else url.searchParams.delete("selected");
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
  }, [focus, view, depth, selected]);

  // ---- Hands on: mouse, trackpad, touch, keyboard ----
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; dist: number; moved: boolean } | null>(null);
  const track = useRef<{ t: number; x: number; y: number }[]>([]);
  const lastMoved = useRef(false);

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    let idle = 0;
    const onWheel = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest("[data-no-pan]")) return;
      e.preventDefault();
      const cam = camera.current!;
      const rect = el.getBoundingClientRect();
      const line = e.deltaMode ? 16 : 1;
      if (e.ctrlKey || e.metaKey) cam.zoom(Math.exp(-Math.max(-40, Math.min(40, e.deltaY * line)) * 0.01), e.clientX - rect.left, e.clientY - rect.top);
      else cam.pan(-(e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX) * line, e.shiftKey && !e.deltaX ? 0 : -e.deltaY * line);
      window.clearTimeout(idle);
      idle = window.setTimeout(() => cam.settle(), 130);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      window.clearTimeout(idle);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  const mid = () => {
    const pts = [...pointers.current.values()];
    const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    return { x, y, dist };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-no-pan]") || (e.pointerType === "mouse" && e.button !== 0)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { ...mid(), moved: false };
    lastMoved.current = false;
    track.current = [];
    camera.current?.grab();
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!pointers.current.has(e.pointerId) || !g) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = mid();
    const dx = m.x - g.x;
    const dy = m.y - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 5 && pointers.current.size < 2) return;
    // Capture only once a drag starts, so plain clicks still reach people.
    if (!g.moved) (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    lastMoved.current = true;
    const cam = camera.current!;
    cam.pan(dx, dy);
    if (g.dist && m.dist) {
      const rect = viewport.current!.getBoundingClientRect();
      cam.zoom(m.dist / g.dist, m.x - rect.left, m.y - rect.top);
    }
    track.current.push({ t: e.timeStamp, x: m.x, y: m.y });
    gesture.current = { ...m, moved: true };
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pointers.current.size) {
      gesture.current = { ...mid(), moved: true };
      track.current = [];
      return;
    }
    gesture.current = null;
    const recent = track.current.filter((p) => e.timeStamp - p.t < 90);
    const [a, b] = [recent[0], recent.at(-1)];
    const s = a && b ? (b.t - a.t) / 1000 : 0;
    if (s > 0.008) camera.current?.release((b!.x - a.x) / s, (b!.y - a.y) / s);
    else camera.current?.release();
  };

  const zoomBy = (factor: number) => {
    const cam = camera.current;
    if (!cam) return;
    const r = room(selected ? "person" : "none");
    const [ax, ay] = [r.x + r.width / 2, r.y + r.height / 2];
    const { x, y, k } = cam.view;
    cam.fly((ax - x) / k, (ay - y) / k, Math.min(MAX_K, Math.max(MIN_K, k * factor)), ax, ay, 11);
  };

  const nudge = (dx: number, dy: number) => {
    const cam = camera.current!;
    cam.release(dx * 7, dy * 7);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, select, [data-no-pan]")) {
      if (e.key === "Escape") reset();
      return;
    }
    const moves: Record<string, [number, number]> = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] };
    if (moves[e.key]) {
      e.preventDefault();
      nudge(...moves[e.key]);
    } else if (e.key === "+" || e.key === "=") zoomBy(1.35);
    else if (e.key === "-") zoomBy(1 / 1.35);
    else if (e.key === "0") frame(whole, selected ? "person" : "none");
    else if (e.key === "Escape") reset();
  };

  // ---- What people can do ----
  const reset = () => {
    setSelected(null);
    setLink(null);
    setYear(null);
    setStyling(false);
  };
  const connect = (from: string, to: string | null) => {
    setSelected(null);
    setYear(null);
    setView("everyone"); // the only view sure to hold them both
    setLink({ from, to });
  };
  const centreOn = (id: string, next: TreeView = view === "everyone" ? "hourglass" : view) => {
    setLink(null);
    setYear(null);
    setFocus(id);
    setView(next);
    setSelected(id);
  };
  /** Go to someone: fly there if they are shown, otherwise rebuild the view around them. */
  const goTo = (id: string) => {
    if (!placed.has(id)) return centreOn(id);
    setLink(null);
    setYear(null);
    setSelected(id);
    flyTo(id, Math.max(camera.current?.view.k ?? 1, 0.9));
  };
  const pick = (id: string) => {
    if (lastMoved.current) return;
    if (link && !link.to) {
      if (id !== link.from) connect(link.from, id);
      return;
    }
    if (selected === id) return;
    goTo(id);
  };
  // The tree itself is memoised, so what it calls must keep its identity.
  const latest = useRef({ pick, centreOn, goTo });
  useEffect(() => {
    latest.current = { pick, centreOn, goTo };
  });
  const onPick = useCallback((id: string) => latest.current.pick(id), []);
  const onRefocus = useCallback((id: string) => latest.current.centreOn(id), []);
  useEffect(() => {
    const go = (e: Event) => {
      e.preventDefault();
      latest.current.goTo((e as CustomEvent<string>).detail);
    };
    window.addEventListener(GO_TO, go);
    return () => window.removeEventListener(GO_TO, go);
  }, []);

  const changeView = (v: TreeView) => {
    if (v !== "everyone" && view === "everyone") setFocus(selected ?? meId ?? focus);
    setLink(null);
    setYear(null);
    setView(v);
  };

  const person = selected && !link && year === null ? byId.get(selected) : undefined;
  const firstYear = useMemo(() => Math.min(...[...lives.values()].map((l) => l.born ?? Infinity)), [lives]);
  const hasTime = Number.isFinite(firstYear) && firstYear < thisYear;
  useEffect(() => {
    if (pattern) backdrop.current?.use(pattern);
  }, [pattern]);
  useEffect(() => {
    backdrop.current?.grow(year === null || !hasTime ? 1 : Math.max(0, (year - firstYear) / (thisYear - firstYear)));
  }, [year, hasTime, firstYear, thisYear]);
  const n = view === "everyone" ? people.length : layout.nodes.length;
  const newcomer = arrived ? byId.get(arrived) : undefined;
  const tool = "press flex h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full text-[15px] font-medium hover:bg-ink/6";

  return (
    <div
      ref={viewport}
      tabIndex={0}
      role="application"
      aria-label="Family tree. Drag to move, pinch or use plus and minus to zoom, arrow keys to move around."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target === e.currentTarget && !lastMoved.current) setSelected(null);
      }}
      onDoubleClick={(e) => e.target === e.currentTarget && zoomBy(1.6)}
      className="fixed inset-0 cursor-grab touch-none overflow-clip outline-none select-none active:cursor-grabbing"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-clip">
        <canvas ref={paper} className="absolute max-w-none will-change-transform" />
        <div ref={lamp} className="lamp will-change-transform" />
      </div>
      <div
        ref={world}
        data-intro=""
        className="world pointer-events-none absolute top-0 left-0 origin-top-left will-change-transform [&_.node]:pointer-events-auto"
        style={{ width: layout.width, height: layout.height }}
      >
        <TreeWorld
          layout={layout}
          windowKey={big ? windowKey : null}
          byId={byId}
          partnersOf={partnersOf}
          lives={lives}
          year={year}
          selected={person?.id ?? (link ? link.from : null)}
          lit={lit}
          trace={trace}
          arrived={arrived}
          meId={meId}
          onPick={onPick}
          onRefocus={onRefocus}
        />
      </div>

      <div className={`pointer-events-none absolute top-19 left-5 transition-opacity duration-300 md:left-7 ${person || link || timeOn ? "max-lg:opacity-0" : ""}`}>
        <div className="relative isolate before:absolute before:-inset-3 before:-z-10 before:rounded-full before:bg-ground/60 before:blur-xl max-md:[animation:fade_700ms_4s_reverse_forwards]">
        <h1 className="text-[26px] leading-tight font-semibold tracking-tight md:text-[32px]">{familyName}</h1>
        <p className="text-[15px] text-muted">
          {view === "everyone" ? "" : `${VIEWS.find((v) => v.id === view)!.label} of ${byId.get(focus)?.name ?? "someone"}, `}
          {n} {n === 1 ? "person" : "people"}
        </p>
        </div>
      </div>

      {!link && !timeOn && !(styling && !person) && (
        <div
          data-no-pan
          className={`rise absolute inset-x-0 bottom-[max(92px,calc(80px+env(safe-area-inset-bottom)))] flex justify-center transition-[right] duration-500 ease-out md:bottom-6 ${person ? "max-lg:hidden lg:right-[384px]" : ""}`}
        >
          <div className="glass flex max-w-[calc(100vw-24px)] cursor-auto items-center gap-1 rounded-full p-1.5">
            <Segmented label="Tree view" options={VIEWS} value={view} onChange={changeView} small className="max-lg:hidden" />
            <label className="relative lg:hidden">
              <span className="sr-only">Tree view</span>
              <select
                value={view}
                onChange={(e) => changeView(e.target.value as TreeView)}
                className="h-11 cursor-pointer appearance-none rounded-full bg-fill px-4 text-[15px] font-medium"
              >
                {VIEWS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
            {view !== "everyone" && (
              <div role="group" aria-label="Generations" className="flex items-center rounded-full bg-fill">
                <button type="button" aria-label="Fewer generations" disabled={depth <= 1} onClick={() => setDepth(depth - 1)} className={`${tool} disabled:opacity-35`}>
                  <MinusIcon size={17} />
                </button>
                <span aria-live="polite" className="min-w-5 text-center text-[15px] font-medium tabular-nums">
                  {depth}
                  <span className="sr-only"> generations</span>
                </span>
                <button type="button" aria-label="More generations" disabled={depth >= 10} onClick={() => setDepth(depth + 1)} className={`${tool} disabled:opacity-35`}>
                  <PlusIcon size={17} />
                </button>
              </div>
            )}
            {hasTime && (
              <button
                type="button"
                aria-label="Move through time"
                title="Move through time"
                onClick={() => {
                  setSelected(null);
                  setView("everyone");
                  setYear(thisYear);
                }}
                className={`${tool} xl:px-4`}
              >
                <TimeIcon size={21} />
                <span className="max-xl:hidden">Time</span>
              </button>
            )}
            {people.length > 1 && (
              <button
                type="button"
                aria-label="How are two people related?"
                title="How are two people related?"
                onClick={() => connect(selected ?? meId ?? focus, null)}
                className={`${tool} xl:px-4`}
              >
                <PathIcon size={20} />
                <span className="max-xl:hidden">Related</span>
              </button>
            )}
            <button type="button" aria-label="Show the whole tree" title="Show the whole tree" onClick={() => frame(whole, person ? "person" : "none")} className={tool}>
              <FitIcon size={19} />
            </button>
            <button
              type="button"
              aria-label="Change the background"
              title="Change the background"
              onClick={() => {
                setSelected(null);
                setStyling(true);
              }}
              className={tool}
            >
              <PaletteIcon size={20} />
            </button>
          </div>
        </div>
      )}

      {!link && !timeOn && !(styling && !person) && (
        <div
          data-no-pan
          className={`glass absolute right-6 bottom-6 flex flex-col rounded-full p-1.5 transition-transform duration-500 ease-out max-md:hidden ${person ? "max-lg:hidden lg:-translate-x-[372px]" : ""}`}
        >
          <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.35)} className={tool}>
            <PlusIcon size={19} />
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.35)} className={tool}>
            <MinusIcon size={19} />
          </button>
        </div>
      )}

      {timeOn && (
        <TimeBar
          year={year}
          from={Math.floor(firstYear)}
          to={thisYear}
          people={people}
          lives={lives}
          onYear={setYear}
          onClose={() => setYear(null)}
        />
      )}

      {styling && !person && !link && !timeOn && (
        <div
          data-no-pan
          role="group"
          aria-label="Background"
          className="rise glass absolute inset-x-3 bottom-[max(92px,calc(80px+env(safe-area-inset-bottom)))] mx-auto max-w-xl cursor-auto rounded-[28px] p-4 md:bottom-6 md:p-5"
        >
          <CloseButton label="Close" onClick={() => setStyling(false)} className="absolute top-3.5 right-3.5" />
          <LookPicker />
        </div>
      )}

      {link && (
        <RelatedCard
          key={`${link.from}-${link.to}`}
          link={link}
          chain={chain}
          run={trace?.run ?? 0}
          graph={graph}
          byId={byId}
          meId={meId}
          onClose={() => setLink(null)}
          onAgain={() => connect(link.from, null)}
        />
      )}

      {newcomer && !person && !link && !timeOn && (
        <p
          role="status"
          className="glass pointer-events-none absolute top-20 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full px-5 py-3 text-center text-[15px] font-medium [animation:rise_600ms_var(--ease-out)_700ms_backwards,fade_500ms_6s_reverse_forwards]"
        >
          {newcomer.name} is on the tree
        </p>
      )}

      {person && (
        <PersonPanel
          person={person}
          graph={graph}
          byId={byId}
          focusId={view === "everyone" ? null : focus}
          meId={meId}
          onSelect={goTo}
          onFocus={(id) => centreOn(id, "hourglass")}
          onConnect={() => (meId && meId !== person.id ? connect(meId, person.id) : connect(person.id, null))}
          onClose={() => setSelected(null)}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}

export function CloseButton({ label, onClick, className = "" }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={`press flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-ink/8 text-ink-2 hover:bg-ink/14 ${className}`}
    >
      <CloseIcon size={17} strokeWidth={2.2} />
    </button>
  );
}

