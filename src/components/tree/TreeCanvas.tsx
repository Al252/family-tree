"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CloseIcon, FitIcon, MinusIcon, PathIcon, PlayIcon, PlusIcon, SearchIcon, SoundIcon, SunMoonIcon } from "@/components/icons";
import { chirp } from "@/lib/chirp";
import { kinPath, kinship } from "@/lib/kinship";
import { CARD_H, CARD_W, FamilyGraph, layoutTree, type TreeFamily, type TreePerson, type TreeView } from "@/lib/tree-layout";
import { useStored } from "@/lib/use-stored";
import { PersonPanel } from "./PersonPanel";
import { SKIES, Sky, useClockSky, type SkyTime } from "./Sky";
import { TreeWorld, type Trail } from "./TreeWorld";

export type CanvasPerson = TreePerson & { birthPlace: string | null; birthText: string | null };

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
  /** Someone who was just added, to hatch on arrival. */
  hatching: string | null;
  /** Viewers see no add or edit controls. */
  canEdit?: boolean;
}

const VIEWS: { id: TreeView; label: string; hint: string }[] = [
  { id: "everyone", label: "Everyone", hint: "The whole family" },
  { id: "hourglass", label: "Hourglass", hint: "Ancestors and descendants of one person" },
  { id: "ancestors", label: "Ancestors", hint: "Parents, grandparents and further back" },
  { id: "descendants", label: "Descendants", hint: "Children, grandchildren and further down" },
];

const MIN_K = 0.15;
const MAX_K = 2;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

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
  hatching,
  canEdit = true,
}: Props) {
  const graph = useMemo(() => new FamilyGraph(people, families), [people, families]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const [view, setView] = useState<TreeView>(initialView);
  const [focus, setFocus] = useState<string>(initialFocus ?? initialSelected ?? defaultFocus);
  const [depth, setDepth] = useState(initialDepth);
  const [selected, setSelectedState] = useState<string | null>(initialSelected ?? (hatching || initialView === "everyone" ? null : focus));
  // On phones the person sheet covers the tree, so it only opens once someone is tapped.
  const [sheetOpen, setSheetOpen] = useState(!!initialSelected);
  const [t, setT] = useState({ x: 0, y: 0, k: 1 });
  const [animate, setAnimate] = useState(false);
  // "How are we related?": from one person, to another once picked.
  const [link, setLink] = useState<{ from: string; to: string | null } | null>(null);
  const [arrived, setArrived] = useState(false);
  const [sound, setSound] = useStored("ft-sound", "off");
  const [skyChoice, setSkyChoice] = useStored("ft-sky", "auto");
  const clockSky = useClockSky();
  const sky: SkyTime = (SKIES as readonly string[]).includes(skyChoice) ? (skyChoice as SkyTime) : clockSky;

  const setSelected = (id: string | null) => {
    setSelectedState(id);
    setSheetOpen(!!id);
  };

  const layout = useMemo(
    () => layoutTree(graph, focus, { view, generationsUp: depth, generationsDown: depth }),
    [graph, focus, view, depth],
  );
  const placed = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);

  const viewport = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([1600, 1000]);
  useEffect(() => {
    const watch = new ResizeObserver(([e]) => setSize([e.contentRect.width, e.contentRect.height]));
    if (viewport.current) watch.observe(viewport.current);
    return () => watch.disconnect();
  }, []);

  // Keep the URL in step so a refresh or a shared link opens the same view.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("view", view);
    if (view === "everyone") url.searchParams.delete("focus");
    else url.searchParams.set("focus", focus);
    if (depth !== 3 && view !== "everyone") url.searchParams.set("gen", String(depth));
    else url.searchParams.delete("gen");
    if (selected && (view === "everyone" || selected !== focus)) url.searchParams.set("selected", selected);
    else url.searchParams.delete("selected");
    url.searchParams.delete("new");
    window.history.replaceState(window.history.state, "", url);
  }, [focus, view, depth, selected]);

  const glide = () => {
    setAnimate(true);
    window.setTimeout(() => setAnimate(false), 450);
  };

  /**
   * The part of the canvas not covered: by the controls, by the person card (at the side on wide screens, a sheet
   * from below on phones, where the controls make way for it), or by the "How are we related?" card.
   */
  const room = useCallback((cover: "none" | "person" | "link") => {
    const rect = viewport.current!.getBoundingClientRect();
    const wide = window.innerWidth >= 1024;
    const right = cover === "person" && wide ? 364 : 0;
    const top = wide ? 76 : cover === "none" ? 124 : 12;
    const below = cover === "link" ? 226 : wide ? 12 : cover === "person" ? window.innerHeight / 2 : 76;
    return { x: 0, y: top, width: rect.width - right, height: Math.max(150, rect.height - top - below) };
  }, []);

  const centerOn = useCallback(
    (id: string, k?: number) => {
      const node = placed.get(id);
      if (!viewport.current || !node) return;
      const r = room("person");
      setT((cur) => {
        const kk = clampK(k ?? Math.max(cur.k, 0.7));
        return { k: kk, x: r.x + r.width / 2 - (node.x + CARD_W / 2) * kk, y: r.y + r.height / 2 - (node.y + CARD_H / 2) * kk };
      });
    },
    [placed, room],
  );

  /** Slide someone out from under the person card (at the side, or from below on phones) and the controls. */
  const reveal = (id: string) => {
    const node = placed.get(id);
    if (!viewport.current || !node) return;
    const r = room("person");
    const into = (at: number, size: number, from: number, space: number) =>
      Math.min(Math.max(at, from), Math.max(from, from + space - size)) - at;
    const dx = into(t.x + node.x * t.k, CARD_W * t.k, r.x + 8, r.width - 16);
    const dy = into(t.y + node.y * t.k, CARD_H * t.k, r.y + 8, r.height - 16);
    if (!dx && !dy) return;
    glide();
    setT((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
  };

  /** Show a rectangle of the tree as large as fits. */
  const frame = useCallback(
    (box: { x: number; y: number; width: number; height: number }, cover: "none" | "person" | "link") => {
      if (!viewport.current || !box.width) return;
      const r = room(cover);
      const k = clampK(Math.min(r.width / box.width, r.height / box.height, 1.15));
      setT({ k, x: r.x + (r.width - box.width * k) / 2 - box.x * k, y: r.y + (r.height - box.height * k) / 2 - box.y * k });
    },
    [room],
  );
  const fit = useCallback(
    () => frame({ x: 0, y: 0, width: layout.width, height: layout.height }, sheetOpen ? "person" : "none"),
    [frame, layout, sheetOpen],
  );

  const chain = useMemo(() => (link?.to ? kinPath(graph, link.from, link.to) : null), [graph, link]);
  const trail = useMemo<Trail | null>(() => (chain ? { ids: chain, key: chain.join() } : null), [chain]);

  // When the layout changes: show it whole if it can be read that way, otherwise centre on the person that matters.
  useEffect(() => {
    if (!viewport.current || !layout.width) return;
    glide();
    if (chain) {
      const spots = chain.map((id) => placed.get(id)).filter((n) => !!n);
      const x = Math.min(...spots.map((n) => n.x)) - 40;
      const y = Math.min(...spots.map((n) => n.y)) - 70;
      frame(
        {
          x,
          y,
          width: Math.max(...spots.map((n) => n.x)) + CARD_W + 40 - x,
          height: Math.max(...spots.map((n) => n.y)) + CARD_H + 20 - y,
        },
        "link",
      );
      return;
    }
    const r = room(sheetOpen ? "person" : "none");
    const fitK = Math.min(r.width / layout.width, r.height / layout.height, 1);
    // The whole-family view is an overview, so accept a smaller scale before giving up on fitting it.
    if (fitK >= (view === "everyone" ? 0.35 : 0.5)) fit();
    // Too big to read whole: start with you, or with the oldest couple of the biggest family line.
    else centerOn(view === "everyone" ? (meId ?? layout.nodes[0].id) : focus, Math.max(0.6, Math.min(1, r.width / 900)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, chain]);

  // ---- Pan and zoom (mouse, trackpad, touch, keyboard) ----
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; dist: number; moved: boolean } | null>(null);
  const lastMoved = useRef(false);

  const zoomAt = (factor: number, cx: number, cy: number) =>
    setT((cur) => {
      const k = clampK(cur.k * factor);
      const f = k / cur.k;
      return { k, x: cx - (cx - cur.x) * f, y: cy - (cy - cur.y) * f };
    });

  const zoomBy = (factor: number) => {
    const rect = viewport.current?.getBoundingClientRect();
    if (!rect) return;
    glide();
    zoomAt(factor, rect.width / 2, rect.height / 2);
  };

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
      else setT((cur) => ({ ...cur, x: cur.x - e.deltaX, y: cur.y - e.deltaY }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const mid = () => {
    const pts = [...pointers.current.values()];
    const x = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const y = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    return { x, y, dist };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-no-pan]")) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { ...mid(), moved: false };
    lastMoved.current = false;
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = mid();
    const g = gesture.current;
    const dx = m.x - g.x;
    const dy = m.y - g.y;
    if (!g.moved && Math.abs(dx) + Math.abs(dy) < 4 && pointers.current.size < 2) return;
    if (!g.moved) {
      g.moved = true;
      // Capture only once a drag starts, so plain clicks still reach the person cards.
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
    lastMoved.current = true;
    const rect = viewport.current!.getBoundingClientRect();
    setT((cur) => {
      let { x, y, k } = cur;
      x += dx;
      y += dy;
      if (g.dist && m.dist) {
        const nk = clampK(k * (m.dist / g.dist));
        const f = nk / k;
        const cx = m.x - rect.left;
        const cy = m.y - rect.top;
        x = cx - (cx - x) * f;
        y = cy - (cy - y) * f;
        k = nk;
      }
      return { x, y, k };
    });
    gesture.current = { ...m, moved: true };
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    gesture.current = pointers.current.size ? { ...mid(), moved: true } : null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest("input, select")) return;
    const step = 60;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [step, 0],
      ArrowRight: [-step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      setT((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
    } else if (e.key === "+" || e.key === "=") zoomBy(1.2);
    else if (e.key === "-") zoomBy(1 / 1.2);
    else if (e.key === "Escape") {
      setSelected(null);
      endLink();
    }
  };

  const endLink = () => {
    setLink(null);
    setArrived(false);
  };
  const connect = (from: string, to: string | null) => {
    setSelected(null);
    setArrived(false);
    setView("everyone"); // the only view sure to hold them both
    setLink({ from, to });
  };

  const showFocused = (id: string, nextView: TreeView = view === "everyone" ? "hourglass" : view) => {
    endLink();
    setFocus(id);
    setView(nextView);
    setSelected(id);
  };

  /** Jump to someone: centre on them here if they are shown, otherwise refocus on them. */
  const goTo = (id: string) => {
    endLink();
    setSelected(id);
    if (sound === "on") chirp(byId.get(id)?.name ?? "");
    if (placed.has(id)) {
      glide();
      centerOn(id, Math.max(t.k, 0.8));
    } else showFocused(id);
  };

  const selectedPerson = selected ? byId.get(selected) : undefined;
  const focusPerson = byId.get(focus);
  const linkedIds = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set([
      selected,
      ...graph.parents(selected),
      ...graph.partners(selected),
      ...graph.children(selected),
      ...graph.siblings(selected),
    ]);
  }, [graph, selected]);
  const allIds = useMemo(() => new Set(people.map((p) => p.id)), [people]);
  const partnerOf = useCallback((id: string) => graph.partners(id)[0], [graph]);

  // The tree itself is memoised, so what it calls must keep its identity while the tree is dragged.
  const pickNow = (id: string) => {
    if (lastMoved.current) return;
    if (sound === "on") chirp(byId.get(id)?.name ?? "");
    if (link && !link.to) {
      if (id !== link.from) connect(link.from, id);
      return;
    }
    endLink();
    setSelected(id);
    reveal(id);
  };
  const latest = useRef({ pickNow, showFocused, sound });
  useEffect(() => {
    latest.current = { pickNow, showFocused, sound };
  });
  const onPick = useCallback((id: string) => latest.current.pickNow(id), []);
  const onRefocus = useCallback((id: string) => latest.current.showFocused(id), []);
  const endOfTrail = chain?.at(-1);
  const onArrive = useCallback(() => {
    setArrived(true);
    if (latest.current.sound === "on" && endOfTrail) chirp(endOfTrail, 4);
  }, [endOfTrail]);

  const surprise = () => {
    const others = people.filter((p) => p.id !== selected);
    if (others.length) goTo(others[Math.floor(Math.random() * others.length)].id);
  };

  // Big trees only draw what is on or near the screen, in steps, so most drags redraw nothing.
  const windowKey = useMemo(() => {
    if (layout.nodes.length <= 80) return null;
    const [w, h] = size;
    const step = Math.max(400, w / t.k / 2);
    const left = Math.floor(-t.x / t.k / step - 1) * step;
    const top = Math.floor(-t.y / t.k / step - 1) * step;
    return [left, top, left + Math.ceil(w / t.k / step + 3) * step, top + Math.ceil(h / t.k / step + 3) * step].map(Math.round).join();
  }, [layout, t, size]);

  const subtitle =
    view === "everyone"
      ? `Whole family · ${people.length} ${people.length === 1 ? "person" : "people"}`
      : `${VIEWS.find((v) => v.id === view)!.label} of ${focusPerson?.name ?? "—"} · ${layout.nodes.length} shown`;

  // On phones the person sheet and the "related" card need the space the controls take.
  const covered = !!link || (!!selectedPerson && sheetOpen);
  const round =
    "flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-white text-ink shadow-[0_3px_0_rgba(20,40,30,0.22)] transition-transform duration-200 ease-spring hover:scale-110 active:scale-95";
  const nextSky = SKIES[(SKIES.indexOf(sky) + 1) % SKIES.length];

  return (
    <div
      ref={viewport}
      tabIndex={0}
      role="application"
      aria-label="Family tree. Drag to move, pinch or use plus and minus to zoom, arrow keys to pan."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target === e.currentTarget && !lastMoved.current) setSelected(null);
      }}
      className="relative h-[calc(100dvh-128px)] min-h-[420px] flex-1 cursor-grab touch-none overflow-hidden select-none active:cursor-grabbing md:h-[calc(100dvh-64px)] md:flex-none"
      style={{ "--px": `${t.x}px`, "--py": `${t.y}px` } as React.CSSProperties}
    >
      <Sky time={sky} />
      <div
        className="absolute top-0 left-0 origin-top-left will-change-transform"
        style={{
          transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`,
          transition: animate ? "transform 420ms cubic-bezier(.2,.7,.2,1)" : "none",
          width: layout.width,
          height: layout.height,
          pointerEvents: "none",
        }}
      >
        <div className="[&_button]:pointer-events-auto">
          <TreeWorld
            key={`${view}-${view === "everyone" ? "" : focus}-${depth}`}
            layout={layout}
            windowKey={windowKey}
            byId={byId}
            partnerOf={partnerOf}
            focus={view === "everyone" ? null : focus}
            selected={link?.to ? null : link ? link.from : selected}
            linked={link ? allIds : linkedIds}
            trail={trail}
            arrived={arrived}
            hatching={hatching}
            meId={meId}
            onPick={onPick}
            onRefocus={onRefocus}
            onArrive={onArrive}
          />
        </div>
      </div>

      <div
        data-no-pan
        className={`pointer-events-none absolute inset-x-3 top-3 flex flex-wrap items-start gap-2 *:pointer-events-auto md:inset-x-4 md:top-4 ${selectedPerson ? "lg:right-[372px]" : ""} ${covered ? "max-lg:hidden" : ""}`}
      >
        <div className="rounded-3xl bg-white px-4 py-1.5 shadow-[0_3px_0_rgba(20,40,30,0.18)] max-xl:sr-only">
          <h1 className="font-display text-lg leading-tight">{familyName}</h1>
          <p className="max-w-60 truncate text-[13px] font-semibold text-muted">{subtitle}</p>
        </div>
        <FindPerson people={people} onPick={goTo} />
        <div className="flex max-w-full items-center gap-2">
          <div
            role="group"
            aria-label="Tree view"
            className="flex h-12 min-w-0 gap-0.5 overflow-x-auto rounded-full bg-white p-1.5 shadow-[0_3px_0_rgba(20,40,30,0.18)]"
          >
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                title={v.hint}
                aria-pressed={view === v.id}
                onClick={() => {
                  if (v.id !== "everyone" && view === "everyone") setFocus(selected ?? meId ?? focus);
                  endLink();
                  setView(v.id);
                }}
                className={`shrink-0 cursor-pointer rounded-full px-2 text-[13px] font-extrabold sm:text-sm transition-colors sm:px-3.5 ${view === v.id ? "bg-forest text-white" : "text-ink-2 hover:bg-ground"}`}
              >
                {v.label}
              </button>
            ))}
          </div>
          {view !== "everyone" && (
            <label className="flex h-12 items-center gap-1.5 rounded-full bg-white px-3 text-sm font-bold shadow-[0_3px_0_rgba(20,40,30,0.18)]">
              <span className="sr-only sm:not-sr-only">Generations</span>
              <select
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                aria-label="Generations"
                className="h-9 cursor-pointer rounded-full bg-ground px-2 font-extrabold"
              >
                {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <div data-no-pan className={`absolute bottom-4 left-3 flex gap-2 md:left-4 md:gap-2.5 ${covered ? "max-lg:hidden" : ""}`}>
        <button
          type="button"
          onClick={surprise}
          aria-label="Surprise me: visit someone at random"
          title="Surprise me"
          className={`${round} !bg-sun hover:rotate-12`}
        >
          <PlayIcon size={24} />
        </button>
        {people.length > 1 && (
          <button
            type="button"
            onClick={() => connect(selected ?? meId ?? focus, null)}
            aria-label="How are two people related?"
            title="How are two people related?"
            className={round}
          >
            <PathIcon size={23} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setSkyChoice(nextSky === clockSky ? "auto" : nextSky)}
          aria-label={`Change the sky to ${nextSky}`}
          title={`Change the sky to ${nextSky}`}
          className={round}
        >
          <SunMoonIcon size={24} />
        </button>
        <button
          type="button"
          onClick={() => {
            if (sound !== "on") chirp("hello", 3);
            setSound(sound === "on" ? "off" : "on");
          }}
          aria-pressed={sound === "on"}
          aria-label="Bird sounds"
          title={sound === "on" ? "Turn bird sounds off" : "Turn bird sounds on"}
          className={round}
        >
          <SoundIcon on={sound === "on"} size={23} />
        </button>
      </div>

      <div
        data-no-pan
        className={`absolute right-3 bottom-4 flex flex-col overflow-hidden rounded-full bg-white shadow-[0_3px_0_rgba(20,40,30,0.22)] md:right-4 ${selected ? "lg:right-[376px]" : ""}`}
      >
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => zoomBy(1.25)}
          className="flex h-12 w-12 cursor-pointer items-center justify-center hover:bg-ground"
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => zoomBy(1 / 1.25)}
          className="flex h-12 w-12 cursor-pointer items-center justify-center hover:bg-ground"
        >
          <MinusIcon />
        </button>
        <button
          type="button"
          aria-label="Show the whole tree"
          onClick={() => {
            glide();
            fit();
          }}
          className="flex h-12 w-12 cursor-pointer items-center justify-center hover:bg-ground"
        >
          <FitIcon />
        </button>
      </div>

      {link && (
        <LinkBanner
          link={link}
          chain={chain}
          arrived={arrived}
          graph={graph}
          byId={byId}
          meId={meId}
          onClose={endLink}
          onAgain={() => connect(link.from, null)}
        />
      )}
      {hatching && byId.get(hatching) && !link && !selectedPerson && <HatchToast name={byId.get(hatching)!.name} />}

      {selectedPerson && !link && (
        <PersonPanel
          key={selectedPerson.id}
          person={selectedPerson}
          graph={graph}
          byId={byId}
          focusId={view === "everyone" ? null : focus}
          meId={meId}
          onSelect={goTo}
          onFocus={(id) => showFocused(id, "hourglass")}
          onConnect={() => (meId && meId !== selectedPerson.id ? connect(meId, selectedPerson.id) : connect(selectedPerson.id, null))}
          sheetOpen={sheetOpen}
          onClose={() => setSelected(null)}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}

function HatchToast({ name }: { name: string }) {
  return (
    <p
      role="status"
      className="pointer-events-none absolute top-20 left-1/2 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-forest px-6 py-3 text-center font-display text-lg text-white [animation:pop-in_500ms_var(--ease-spring)_2100ms_both]"
    >
      Welcome to the tree, {name}!
    </p>
  );
}

/** Asks for the second person, then says what they are to each other and through whom. */
function LinkBanner({
  link,
  chain,
  arrived,
  graph,
  byId,
  meId,
  onClose,
  onAgain,
}: {
  link: { from: string; to: string | null };
  chain: string[] | null;
  arrived: boolean;
  graph: FamilyGraph;
  byId: Map<string, CanvasPerson>;
  meId: string | null;
  onClose: () => void;
  onAgain: () => void;
}) {
  const from = byId.get(link.from);
  const to = link.to ? byId.get(link.to) : null;
  if (!from) return null;
  const word = link.to ? kinship(graph, link.from, link.to) : null;
  const whose = link.from === meId ? "your" : `${from.name}’s`;
  const pair = link.from === meId ? `you and ${to?.name}` : `${from.name} and ${to?.name}`;
  return (
    <div
      data-no-pan
      role="status"
      className="pop-in absolute inset-x-3 bottom-4 z-20 mx-auto max-w-2xl cursor-auto rounded-[28px] bg-white p-4 shadow-[0_8px_30px_rgba(10,40,30,0.3)] md:bottom-5 md:p-5"
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute top-3 right-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-muted hover:bg-ground"
      >
        <CloseIcon />
      </button>
      {!to ? (
        <div className="flex items-center gap-3 pr-10">
          <Avatar name={from.name} photoUrl={from.photoUrl} size={52} living={from.isLiving} />
          <p className="text-[17px] font-bold">Now tap anyone to see how they’re related to {link.from === meId ? "you" : from.name}.</p>
        </div>
      ) : (
        <>
          <p className="pr-10 font-display text-xl leading-tight text-balance md:text-2xl">
            {!chain
              ? `The tree doesn’t join ${pair} yet.`
              : !arrived
                ? `Flying from ${link.from === meId ? "you" : from.name} to ${to.name}…`
                : word
                  ? `${to.name} is ${whose} ${word}`
                  : `Marriages join ${pair}`}
          </p>
          {chain && (
            <ol className="mt-3 flex items-start gap-1 overflow-x-auto pb-1">
              {chain.map((id, i) => {
                const p = byId.get(id)!;
                return (
                  <li key={id} className="flex shrink-0 items-start gap-1">
                    {i > 0 && <span aria-hidden="true" className="mt-5 h-1.5 w-3 rounded-full bg-sun md:w-5" />}
                    <span className="flex w-[76px] flex-col items-center gap-1 text-center text-[13px] leading-tight font-bold">
                      <Avatar name={p.name} photoUrl={p.photoUrl} size={46} living={p.isLiving} />
                      <span className="line-clamp-2">{id === meId ? "You" : p.name}</span>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <button type="button" onClick={onAgain} className="link mt-2 cursor-pointer text-[15px]">
            Try someone else
          </button>
        </>
      )}
    </div>
  );
}

function FindPerson({ people, onPick }: { people: CanvasPerson[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const matches = useMemo(() => {
    const term = fold(q.trim());
    if (!term) return [];
    return people
      .filter((p) => fold(p.name).includes(term))
      .sort((a, b) => Number(!fold(a.name).startsWith(term)) - Number(!fold(b.name).startsWith(term)) || a.name.localeCompare(b.name))
      .slice(0, 8);
  }, [people, q]);

  const pick = (id: string) => {
    onPick(id);
    setQ("");
    setOpen(false);
  };

  return (
    <div className="relative w-full sm:w-60">
      <label htmlFor="find-in-tree" className="sr-only">
        Find someone in the tree
      </label>
      <div className="flex h-12 cursor-text items-center gap-2 rounded-full bg-white px-4 shadow-[0_3px_0_rgba(20,40,30,0.18)] focus-within:ring-4 focus-within:ring-sun">
        <SearchIcon className="shrink-0 text-muted" />
        <input
          id="find-in-tree"
          role="combobox"
          aria-expanded={open && matches.length > 0}
          aria-controls="find-in-tree-list"
          aria-activedescendant={matches[active] ? `find-${matches[active].id}` : undefined}
          autoComplete="off"
          value={q}
          placeholder="Find in tree…"
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, matches.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === "Enter" && matches[active]) {
              e.preventDefault();
              pick(matches[active].id);
            } else if (e.key === "Escape") setOpen(false);
          }}
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted"
        />
      </div>
      {open && matches.length > 0 && (
        <ul
          id="find-in-tree-list"
          role="listbox"
          className="absolute right-0 left-0 z-40 mt-2 overflow-hidden rounded-3xl bg-surface py-1.5 shadow-xl"
        >
          {matches.map((p, i) => (
            <li
              key={p.id}
              id={`find-${p.id}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(p.id);
              }}
              onMouseEnter={() => setActive(i)}
              className={`flex cursor-pointer items-center gap-2.5 px-3 py-2 ${i === active ? "bg-accent-soft" : ""}`}
            >
              <Avatar name={p.name} photoUrl={p.photoUrl} size={38} living={p.isLiving} />
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-bold">{p.name}</span>
                {p.label && <span className="block text-xs text-muted">{p.label}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
