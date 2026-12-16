"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { CloseIcon, FitIcon, MinusIcon, PlusIcon } from "@/components/icons";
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
  initialFocus: string;
  initialView: TreeView;
  initialSelected: string | null;
  initialDepth: number;
}

const VIEWS: { id: TreeView; label: string }[] = [
  { id: "ancestors", label: "Ancestors" },
  { id: "descendants", label: "Descendants" },
  { id: "hourglass", label: "Hourglass" },
];

const MIN_K = 0.2;
const MAX_K = 2;
const clampK = (k: number) => Math.min(MAX_K, Math.max(MIN_K, k));

export function TreeCanvas({ people, families, initialFocus, initialView, initialSelected, initialDepth }: Props) {
  const graph = useMemo(() => new FamilyGraph(people, families), [people, families]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const [focus, setFocus] = useState(initialFocus);
  const [view, setView] = useState<TreeView>(initialView);
  const [depth, setDepth] = useState(initialDepth);
  const [selected, setSelectedState] = useState<string | null>(initialSelected ?? initialFocus);
  // On phones the person sheet covers the tree, so it only opens once someone is tapped.
  const [sheetOpen, setSheetOpen] = useState(!!initialSelected);
  const setSelected = (id: string | null) => {
    setSelectedState(id);
    setSheetOpen(!!id);
  };
  const [t, setT] = useState({ x: 0, y: 0, k: 1 });

  const layout = useMemo(
    () => layoutTree(graph, focus, { view, generationsUp: depth, generationsDown: depth }),
    [graph, focus, view, depth],
  );

  const viewport = useRef<HTMLDivElement>(null);

  // Keep the URL in step so a refresh or a shared link opens the same view.
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set("focus", focus);
    url.searchParams.set("view", view);
    if (depth !== 3) url.searchParams.set("gen", String(depth));
    else url.searchParams.delete("gen");
    if (selected && selected !== focus) url.searchParams.set("selected", selected);
    else url.searchParams.delete("selected");
    window.history.replaceState(window.history.state, "", url);
  }, [focus, view, depth, selected]);

  const centerOn = useCallback(
    (id: string, k?: number) => {
      const el = viewport.current;
      const node = layout.nodes.find((n) => n.id === id);
      if (!el || !node) return;
      const rect = el.getBoundingClientRect();
      setT((cur) => {
        const kk = clampK(k ?? cur.k);
        return {
          k: kk,
          x: rect.width / 2 - (node.x + CARD_W / 2) * kk,
          y: rect.height / 2 - (node.y + CARD_H / 2) * kk,
        };
      });
    },
    [layout],
  );

  const fit = useCallback(() => {
    const el = viewport.current;
    if (!el || !layout.width) return;
    const rect = el.getBoundingClientRect();
    const k = clampK(Math.min(rect.width / layout.width, rect.height / layout.height, 1));
    setT({ k, x: (rect.width - layout.width * k) / 2, y: (rect.height - layout.height * k) / 2 });
  }, [layout]);

  // When the focus or view changes, fit small trees and centre large ones on the focus person.
  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (layout.width <= rect.width && layout.height <= rect.height) fit();
    else centerOn(focus, Math.max(0.6, Math.min(1, rect.width / 900)));
  }, [layout, focus, fit, centerOn]);

  // ---- Pan and zoom (mouse, trackpad, touch) ----
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; dist: number; moved: boolean } | null>(null);

  const zoomAt = (factor: number, cx: number, cy: number) =>
    setT((cur) => {
      const k = clampK(cur.k * factor);
      const f = k / cur.k;
      return { k, x: cx - (cx - cur.x) * f, y: cy - (cy - cur.y) * f };
    });

  const zoomBy = (factor: number) => {
    const rect = viewport.current?.getBoundingClientRect();
    if (rect) zoomAt(factor, rect.width / 2, rect.height / 2);
  };

  useEffect(() => {
    const el = viewport.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) {
        zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - rect.left, e.clientY - rect.top);
      } else {
        setT((cur) => ({ ...cur, x: cur.x - e.deltaX, y: cur.y - e.deltaY }));
      }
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
    if ((e.target as HTMLElement).closest("button, a")) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    gesture.current = { ...mid(), moved: false };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const m = mid();
    const g = gesture.current;
    const dx = m.x - g.x;
    const dy = m.y - g.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) g.moved = true;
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
    gesture.current = { ...m, moved: g.moved };
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    gesture.current = pointers.current.size ? { ...mid(), moved: true } : null;
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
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
  };

  const selectedPerson = selected ? byId.get(selected) : undefined;
  const focusPerson = byId.get(focus);

  const refocus = (id: string) => {
    setFocus(id);
    setSelected(id);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 p-4 md:p-6 lg:pr-0">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold md:text-[28px]">Family tree</h1>
            <p className="mt-1 text-sm text-muted">
              Focused on {focusPerson?.name ?? "—"} · {layout.nodes.length} {layout.nodes.length === 1 ? "person" : "people"} shown
            </p>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-sm text-ink-2">
              <span className="hidden sm:inline">Generations</span>
              <select
                aria-label="Generations to show"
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
            <div role="group" aria-label="Tree view" className="flex gap-1 rounded-xl bg-[#e9ecE8] p-1">
              {VIEWS.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  aria-pressed={view === v.id}
                  onClick={() => setView(v.id)}
                  className={`h-9 rounded-[9px] px-3 text-sm ${
                    view === v.id ? "bg-surface font-semibold text-ink shadow-sm" : "text-ink-2 hover:text-ink"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div
          ref={viewport}
          tabIndex={0}
          role="application"
          aria-label="Family tree canvas. Drag to move, pinch or use plus and minus to zoom, arrow keys to pan."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className="dot-grid relative min-h-[460px] flex-1 cursor-grab touch-none overflow-hidden rounded-2xl border border-line bg-surface select-none active:cursor-grabbing"
        >
          <div
            className="absolute top-0 left-0 origin-top-left"
            style={{ transform: `translate(${t.x}px, ${t.y}px) scale(${t.k})`, width: layout.width, height: layout.height }}
          >
            <svg width={layout.width} height={layout.height} className="absolute inset-0 overflow-visible" aria-hidden="true">
              <g fill="none" stroke="#9aa39c" strokeWidth={1.5}>
                {layout.lines.map((l, i) => (
                  <polyline key={i} points={l.map((p) => p.join(",")).join(" ")} />
                ))}
              </g>
              <g fill="#9aa39c">
                {layout.dots.map(([x, y], i) => (
                  <circle key={i} cx={x} cy={y} r={4} />
                ))}
              </g>
            </svg>
            {layout.nodes.map((n) => {
              const p = byId.get(n.id);
              if (!p) return null;
              const isFocus = n.id === focus;
              const isSel = n.id === selected;
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => {
                    if (gesture.current?.moved) return;
                    setSelected(n.id);
                  }}
                  onDoubleClick={() => refocus(n.id)}
                  aria-label={`${p.name}${p.label ? `, ${p.label}` : ""}${isFocus ? ", focus person" : ""}`}
                  aria-pressed={isSel}
                  className={`absolute flex items-center gap-2.5 rounded-xl px-3 text-left transition-shadow ${
                    isFocus
                      ? "border-2 border-accent bg-accent-soft shadow-[0_4px_12px_rgba(47,107,79,0.18)]"
                      : isSel
                        ? "border-2 border-accent/60 bg-surface"
                        : "border border-line-strong bg-surface hover:border-accent/50"
                  }`}
                  style={{ left: n.x, top: n.y, width: CARD_W, height: CARD_H }}
                >
                  <Avatar name={p.name} photoUrl={p.photoUrl} tone={isFocus ? "solid" : p.isLiving ? "green" : "warm"} />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-semibold text-ink">{p.name}</span>
                    {p.label && <span className="truncate text-xs text-muted">{p.label}</span>}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="absolute right-3 bottom-3 flex flex-col gap-1 rounded-xl border border-line bg-surface p-1">
            <button type="button" aria-label="Zoom in" onClick={() => zoomBy(1.2)} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 hover:bg-ground">
              <PlusIcon />
            </button>
            <button type="button" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.2)} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 hover:bg-ground">
              <MinusIcon />
            </button>
            <button type="button" aria-label="Fit tree to screen" onClick={fit} className="flex h-9 w-9 items-center justify-center rounded-lg text-ink-2 hover:bg-ground">
              <FitIcon />
            </button>
          </div>
          <p className="pointer-events-none absolute bottom-3 left-3 hidden rounded-lg bg-surface/90 px-2 py-1 text-xs text-muted sm:block">
            Click to select · double-click to focus · drag to move
          </p>
        </div>
      </section>

      {selectedPerson && (
        <PersonPanel
          person={selectedPerson}
          graph={graph}
          byId={byId}
          focusId={focus}
          onSelect={setSelected}
          onFocus={refocus}
          sheetOpen={sheetOpen}
          onClose={() => setSelected(null)}
        />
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
}: {
  sheetOpen: boolean;
  person: CanvasPerson;
  graph: FamilyGraph;
  byId: Map<string, CanvasPerson>;
  focusId: string;
  onSelect: (id: string) => void;
  onFocus: (id: string) => void;
  onClose: () => void;
}) {
  const rel = person.id !== focusId ? relationshipLabel(graph, focusId, person.id) : null;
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
      className={`${sheetOpen ? "" : "hidden lg:block"} fixed inset-x-0 bottom-16 z-30 max-h-[60dvh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface p-5 shadow-[0_-6px_24px_rgba(0,0,0,0.08)] md:bottom-0 lg:static lg:max-h-none lg:w-[320px] lg:shrink-0 lg:rounded-none lg:border-t-0 lg:border-l lg:p-6 lg:shadow-none`}
    >
      <div className="mx-auto mb-3 h-1 w-10 rounded bg-line-strong lg:hidden" />
      <div className="flex items-start gap-3.5">
        <Avatar name={person.name} photoUrl={person.photoUrl} size={60} tone="solid" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-xl font-semibold break-words">{person.name}</h2>
          <p className="mt-0.5 text-sm text-muted">{birth || person.label || "No dates yet"}</p>
          {rel && <p className="mt-1 text-xs font-semibold tracking-wide text-accent uppercase">{rel} of {byId.get(focusId)?.name}</p>}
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
            Focus here
          </button>
        ) : (
          <Link href={`/people/${person.id}/edit`} className="btn-secondary">
            Edit
          </Link>
        )}
      </div>

      <div className="mt-4">
        <h3 className="mb-2 text-sm font-semibold">Add a relative</h3>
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
      </div>

      <dl className="mt-5 flex flex-col gap-3 border-t border-line pt-4 text-sm">
        {groups.map(([label, ids]) =>
          ids.length ? (
            <div key={label} className="flex justify-between gap-3">
              <dt className="text-muted">{label}</dt>
              <dd className="flex flex-col items-end gap-1 text-right">
                {ids.map((id) => (
                  <button key={id} type="button" onClick={() => onSelect(id)} className="link text-right">
                    {byId.get(id)?.name ?? "Unknown"}
                  </button>
                ))}
              </dd>
            </div>
          ) : null,
        )}
      </dl>
    </aside>
  );
}
