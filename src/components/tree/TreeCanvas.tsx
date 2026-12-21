"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CloseIcon, FitIcon, MinusIcon, PlusIcon, SearchIcon } from "@/components/icons";
import {
  CARD_H,
  CARD_W,
  FamilyGraph,
  layoutTree,
  relationshipLabel,
  type TreeFamily,
  type TreePerson,
  type TreeView,
} from "@/lib/tree-layout";

export type CanvasPerson = TreePerson & { birthPlace: string | null; birthText: string | null };

interface Props {
  people: CanvasPerson[];
  families: TreeFamily[];
  initialFocus: string | null;
  initialView: TreeView;
  initialSelected: string | null;
  initialDepth: number;
  defaultFocus: string;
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
const fold = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export function TreeCanvas({ people, families, initialFocus, initialView, initialSelected, initialDepth, defaultFocus, canEdit = true }: Props) {
  const graph = useMemo(() => new FamilyGraph(people, families), [people, families]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const [view, setView] = useState<TreeView>(initialView);
  const [focus, setFocus] = useState<string>(initialFocus ?? initialSelected ?? defaultFocus);
  const [depth, setDepth] = useState(initialDepth);
  const [selected, setSelectedState] = useState<string | null>(initialSelected ?? (initialView === "everyone" ? null : focus));
  // On phones the person sheet covers the tree, so it only opens once someone is tapped.
  const [sheetOpen, setSheetOpen] = useState(!!initialSelected);
  const [t, setT] = useState({ x: 0, y: 0, k: 1 });
  const [animate, setAnimate] = useState(false);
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
    window.history.replaceState(window.history.state, "", url);
  }, [focus, view, depth, selected]);

  const glide = () => {
    setAnimate(true);
    window.setTimeout(() => setAnimate(false), 450);
  };

  const centerOn = useCallback(
    (id: string, k?: number) => {
      const el = viewport.current;
      const node = placed.get(id);
      if (!el || !node) return;
      const rect = el.getBoundingClientRect();
      setT((cur) => {
        const kk = clampK(k ?? Math.max(cur.k, 0.7));
        return { k: kk, x: rect.width / 2 - (node.x + CARD_W / 2) * kk, y: rect.height / 2 - (node.y + CARD_H / 2) * kk };
      });
    },
    [placed],
  );

  const fit = useCallback(() => {
    const el = viewport.current;
    if (!el || !layout.width) return;
    const rect = el.getBoundingClientRect();
    const k = clampK(Math.min(rect.width / layout.width, rect.height / layout.height, 1));
    setT({ k, x: (rect.width - layout.width * k) / 2, y: Math.max(0, (rect.height - layout.height * k) / 2) });
  }, [layout]);

  // When the layout changes: show it whole if it can be read that way, otherwise centre on the person that matters.
  useEffect(() => {
    const el = viewport.current;
    if (!el || !layout.width) return;
    const rect = el.getBoundingClientRect();
    const fitK = Math.min(rect.width / layout.width, rect.height / layout.height, 1);
    glide();
    // The whole-family view is an overview, so accept a smaller scale before giving up on fitting it.
    if (fitK >= (view === "everyone" ? 0.35 : 0.55)) fit();
    else if (view === "everyone") {
      // Big tree: start at the top-left family line, at a readable size.
      const k = Math.max(0.6, Math.min(1, rect.width / 1100));
      setT({ k, x: 24, y: 24 });
    } else centerOn(focus, Math.max(0.6, Math.min(1, rect.width / 900)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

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
    const moves: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      setT((cur) => ({ ...cur, x: cur.x + dx, y: cur.y + dy }));
    } else if (e.key === "+" || e.key === "=") zoomBy(1.2);
    else if (e.key === "-") zoomBy(1 / 1.2);
    else if (e.key === "Escape") setSelected(null);
  };

  const showFocused = (id: string, nextView: TreeView = view === "everyone" ? "hourglass" : view) => {
    setFocus(id);
    setView(nextView);
    setSelected(id);
  };

  /** Jump to someone: centre on them here if they are shown, otherwise refocus on them. */
  const goTo = (id: string) => {
    setSelected(id);
    if (placed.has(id)) {
      glide();
      centerOn(id, Math.max(t.k, 0.8));
    } else showFocused(id);
  };

  const selectedPerson = selected ? byId.get(selected) : undefined;
  const focusPerson = byId.get(focus);
  const linkedIds = useMemo(() => {
    if (!selected) return new Set<string>();
    return new Set([selected, ...graph.parents(selected), ...graph.partners(selected), ...graph.children(selected)]);
  }, [graph, selected]);

  const subtitle =
    view === "everyone"
      ? `Whole family · ${people.length} ${people.length === 1 ? "person" : "people"}`
      : `${VIEWS.find((v) => v.id === view)!.label} of ${focusPerson?.name ?? "—"} · ${layout.nodes.length} shown`;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:h-[calc(100dvh-65px)] lg:flex-row">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-3 sm:p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl font-semibold md:text-[28px]">Family tree</h1>
            <p className="mt-0.5 truncate text-sm text-muted">{subtitle}</p>
          </div>
          <FindPerson people={people} onPick={goTo} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="Tree view" className="flex gap-1 overflow-x-auto rounded-xl bg-[#e9ece8] p-1">
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                title={v.hint}
                aria-pressed={view === v.id}
                onClick={() => {
                  if (v.id !== "everyone" && view === "everyone" && selected) setFocus(selected);
                  setView(v.id);
                }}
                className={`h-9 shrink-0 rounded-[9px] px-3 text-sm transition-colors ${
                  view === v.id ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-2 hover:text-ink"
                }`}
              >
                {v.label}
              </button>
            ))}
          </div>
          {view !== "everyone" && (
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <span>Generations</span>
              <select
                value={depth}
                onChange={(e) => setDepth(Number(e.target.value))}
                className="h-9 rounded-[9px] border border-line-strong bg-surface px-2 text-sm"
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
          className="dot-grid relative min-h-[62dvh] flex-1 cursor-grab touch-none overflow-hidden rounded-2xl border border-line bg-surface select-none active:cursor-grabbing lg:min-h-0"
        >
          <div
            className="absolute top-0 left-0 origin-top-left will-change-transform"
            style={{
              transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`,
              transition: animate ? "transform 420ms cubic-bezier(.2,.7,.2,1)" : "none",
              width: layout.width,
              height: layout.height,
            }}
          >
            <svg width={layout.width} height={layout.height} className="pointer-events-none absolute inset-0 overflow-visible" aria-hidden="true">
              <g fill="none" stroke="#a7afa9" strokeWidth={1.5} strokeLinejoin="round">
                {layout.lines.map((l, i) => (
                  <polyline key={i} points={l.map((p) => p.join(",")).join(" ")} />
                ))}
              </g>
              <g fill="none" stroke="#a7afa9" strokeWidth={1.5} strokeDasharray="5 5" strokeLinejoin="round">
                {layout.links.map((l, i) => (
                  <polyline key={i} points={l.map((p) => p.join(",")).join(" ")} />
                ))}
              </g>
              <g fill="#a7afa9">
                {layout.dots.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={4} />
                ))}
              </g>
            </svg>
            {layout.nodes.map((n) => {
              const p = byId.get(n.id);
              if (!p) return null;
              const isFocus = view !== "everyone" && n.id === focus;
              const isSel = n.id === selected;
              const dim = selected && !linkedIds.has(n.id);
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (lastMoved.current) return;
                    setSelected(n.id);
                  }}
                  onDoubleClick={() => showFocused(n.id)}
                  aria-label={`${p.name}${p.label ? `, ${p.label}` : ""}${isFocus ? ", focus person" : ""}`}
                  aria-pressed={isSel}
                  className={`group absolute flex items-center gap-2.5 overflow-hidden rounded-xl px-3 text-left transition-[box-shadow,opacity,border-color] duration-200 ${
                    isSel
                      ? "border-2 border-accent bg-accent-soft shadow-[0_6px_16px_rgba(47,107,79,0.22)]"
                      : isFocus
                        ? "border-2 border-accent/70 bg-surface shadow-[0_4px_12px_rgba(47,107,79,0.14)]"
                        : "border border-line-strong bg-surface shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-accent/50 hover:shadow-md"
                  } ${dim ? "opacity-55" : ""}`}
                  style={{ left: n.x, top: n.y, width: CARD_W, height: CARD_H }}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute inset-y-0 left-0 w-1 ${p.sex === "female" ? "bg-[#c9a27a]" : p.sex === "male" ? "bg-[#7fa38f]" : "bg-line-strong"}`}
                  />
                  <Avatar name={p.name} photoUrl={p.photoUrl} tone={isSel || isFocus ? "solid" : p.isLiving ? "green" : "warm"} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold text-ink">{p.name}</span>
                    {p.label && <span className="truncate text-xs text-muted">{p.label}</span>}
                  </span>
                </button>
              );
            })}
          </div>

          <div data-no-pan className="absolute right-3 bottom-3 flex flex-col gap-1 rounded-xl border border-line bg-surface/95 p-1 shadow-sm backdrop-blur">
            <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.25)} className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-2 hover:bg-ground">
              <PlusIcon />
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.25)} className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-2 hover:bg-ground">
              <MinusIcon />
            </button>
            <button
              type="button"
              aria-label="Show the whole tree"
              onClick={() => {
                glide();
                fit();
              }}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-ink-2 hover:bg-ground"
            >
              <FitIcon />
            </button>
          </div>
          <p className="pointer-events-none absolute bottom-3 left-3 hidden rounded-lg bg-surface/90 px-2 py-1 text-xs text-muted md:block">
            Click a person for details · double-click to centre the tree on them · drag to move
          </p>
        </div>
      </section>

      {selectedPerson && (
        <PersonPanel
          person={selectedPerson}
          graph={graph}
          byId={byId}
          focusId={view === "everyone" ? null : focus}
          onSelect={goTo}
          onFocus={(id) => showFocused(id, "hourglass")}
          sheetOpen={sheetOpen}
          onClose={() => setSelected(null)}
          canEdit={canEdit}
        />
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
    <div className="relative w-full sm:w-64">
      <label htmlFor="find-in-tree" className="sr-only">
        Find someone in the tree
      </label>
      <div className="flex h-10 items-center gap-2 rounded-[10px] border border-line-strong bg-surface px-3 focus-within:border-accent">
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
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted"
        />
      </div>
      {open && matches.length > 0 && (
        <ul id="find-in-tree-list" role="listbox" className="absolute right-0 left-0 z-40 mt-1 overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-lg">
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
              <Avatar name={p.name} photoUrl={p.photoUrl} size={28} tone={p.isLiving ? "green" : "warm"} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{p.name}</span>
                {p.label && <span className="block text-xs text-muted">{p.label}</span>}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PersonPanel({
  person,
  graph,
  byId,
  focusId,
  onSelect,
  onFocus,
  onClose,
  sheetOpen,
  canEdit,
}: {
  person: CanvasPerson;
  graph: FamilyGraph;
  byId: Map<string, CanvasPerson>;
  focusId: string | null;
  onSelect: (id: string) => void;
  onFocus: (id: string) => void;
  onClose: () => void;
  sheetOpen: boolean;
  canEdit: boolean;
}) {
  const rel = focusId && person.id !== focusId ? relationshipLabel(graph, focusId, person.id) : null;
  const groups: [string, string[]][] = [
    ["Parents", graph.parents(person.id)],
    ["Partners", graph.partners(person.id)],
    ["Children", graph.children(person.id)],
    ["Siblings", graph.siblings(person.id)],
  ];
  const birth = [person.birthText && `Born ${person.birthText}`, person.birthPlace].filter(Boolean).join(" · ");
  const add = (relation: string) => `/people/new?relation=${relation}&of=${person.id}`;

  return (
    <aside
      aria-label={`${person.name} details`}
      className={`${sheetOpen ? "" : "hidden lg:block"} fixed inset-x-0 bottom-16 z-30 max-h-[62dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-5 shadow-[0_-8px_30px_rgba(0,0,0,0.12)] md:bottom-0 lg:static lg:max-h-none lg:w-[330px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-l lg:p-6 lg:shadow-none`}
    >
      <div className="mx-auto mb-3 h-1 w-10 rounded bg-line-strong lg:hidden" />
      <div className="flex items-start gap-3.5">
        <Avatar name={person.name} photoUrl={person.photoUrl} size={64} tone="solid" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl leading-tight font-semibold break-words">{person.name}</h2>
          <p className="mt-1 text-sm text-muted">{birth || person.label || "No dates yet"}</p>
          {person.label && birth && <p className="text-sm text-muted">{person.label}</p>}
          {rel && (
            <p className="mt-1.5 inline-block rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-strong">
              {rel} of {byId.get(focusId!)?.name}
            </p>
          )}
        </div>
        <button type="button" aria-label="Close details" onClick={onClose} className="-mt-1 -mr-1 flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-ground">
          <CloseIcon />
        </button>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <Link href={`/people/${person.id}`} className="btn-primary">
          View profile
        </Link>
        {person.id !== focusId ? (
          <button type="button" onClick={() => onFocus(person.id)} className="btn-secondary">
            Centre tree here
          </button>
        ) : canEdit ? (
          <Link href={`/people/${person.id}/edit`} className="btn-secondary">
            Edit
          </Link>
        ) : null}
      </div>

      {canEdit && <div className="mt-5">
        <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted uppercase">Add a relative</h3>
        <div className="grid grid-cols-4 gap-1.5">
          {[
            ["parent", "Parent"],
            ["partner", "Partner"],
            ["child", "Child"],
            ["sibling", "Sibling"],
          ].map(([r, label]) => (
            <Link key={r} href={add(r)} className="flex h-10 items-center justify-center rounded-[10px] border border-dashed border-accent/60 text-xs font-semibold text-accent hover:bg-accent-soft">
              + {label}
            </Link>
          ))}
        </div>
      </div>}

      {groups.some(([, ids]) => ids.length) && (
        <dl className="mt-5 flex flex-col gap-3 border-t border-line pt-4 text-sm">
          {groups.map(([label, ids]) =>
            ids.length ? (
              <div key={label}>
                <dt className="mb-1 text-xs font-semibold tracking-wide text-muted uppercase">{label}</dt>
                <dd className="flex flex-col">
                  {ids.map((id) => {
                    const p = byId.get(id);
                    if (!p) return null;
                    return (
                      <button key={id} type="button" onClick={() => onSelect(id)} className="-mx-2 flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-ground">
                        <Avatar name={p.name} photoUrl={p.photoUrl} size={28} tone={p.isLiving ? "green" : "warm"} />
                        <span className="min-w-0 flex-1 truncate font-medium">{p.name}</span>
                        <span className="shrink-0 text-xs text-muted">{p.label}</span>
                      </button>
                    );
                  })}
                </dd>
              </div>
            ) : null,
          )}
        </dl>
      )}
    </aside>
  );
}
