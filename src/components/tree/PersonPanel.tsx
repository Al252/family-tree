"use client";

import Link from "next/link";
import { ViewTransition, useEffect, useRef } from "react";
import { Avatar } from "@/components/Avatar";
import { ChevronIcon, EditIcon, FocusIcon, PathIcon, PersonIcon } from "@/components/icons";
import { kinship } from "@/lib/kinship";
import { opening } from "@/lib/opening";
import type { FamilyGraph } from "@/lib/tree-layout";
import { CloseButton, type CanvasPerson } from "./TreeCanvas";
import { useSheet } from "./use-sheet";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const TILE =
  "press flex flex-1 cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl bg-ink/6 py-2.5 text-[13px] font-medium text-accent hover:bg-ink/10";

export function PersonPanel({
  person,
  graph,
  byId,
  focusId,
  meId,
  onSelect,
  onFocus,
  onConnect,
  onClose,
  canEdit,
}: {
  person: CanvasPerson;
  graph: FamilyGraph;
  byId: Map<string, CanvasPerson>;
  focusId: string | null;
  meId: string | null;
  onSelect: (id: string) => void;
  onFocus: (id: string) => void;
  onConnect: () => void;
  onClose: () => void;
  canEdit: boolean;
}) {
  const sheet = useSheet(onClose);
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Newer browsers return a promise here, which must not reach React as a clean-up.
    void scroller.current?.scrollTo(0, 0);
  }, [person.id]);

  const toMe = meId && meId !== person.id ? kinship(graph, meId, person.id) : null;
  const toFocus = !toMe && focusId && focusId !== person.id ? kinship(graph, focusId, person.id) : null;
  const relation =
    person.id === meId ? "You" : toMe ? `Your ${toMe}` : toFocus ? `${capital(toFocus)} of ${byId.get(focusId!)?.name}` : null;
  const groups: [string, string[]][] = [
    ["Parents", graph.parents(person.id)],
    ["Partners", graph.partners(person.id)],
    ["Children", graph.children(person.id)],
    ["Siblings", graph.siblings(person.id)],
  ];
  const birth = [person.birthText && `Born ${person.birthText}`, person.birthPlace].filter(Boolean).join(", ");

  return (
    <aside
      ref={sheet}
      data-no-pan
      data-sheet
      aria-label={`${person.name} details`}
      className="glass fixed inset-x-0 bottom-0 z-30 flex h-[88dvh] cursor-auto flex-col overflow-hidden rounded-t-[30px] select-text max-lg:invisible lg:absolute lg:inset-x-auto lg:top-20 lg:right-6 lg:bottom-auto lg:h-auto lg:max-h-[calc(100%-104px)] lg:w-[348px] lg:rounded-[30px] lg:[animation:rise_460ms_var(--ease-out)]"
    >
      <div data-grab className="flex h-6 shrink-0 touch-none items-center justify-center lg:hidden">
        <span className="h-[5px] w-10 rounded-full bg-ink/22" />
      </div>
      <CloseButton label="Close details" onClick={onClose} className="absolute top-4 right-4 z-10" />
      <div ref={scroller} data-scroll className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-8 lg:pt-6 lg:pb-5">
        <div key={person.id} className="[animation:fade_320ms]">
          <div className="flex items-center gap-4 lg:flex-col lg:text-center">
            <ViewTransition name={`face-${person.id}`} share="morph" default="none">
              <span className="rounded-full">
                <Avatar name={person.name} photoUrl={person.photoUrl} size={96} />
              </span>
            </ViewTransition>
            <div className="min-w-0 max-lg:pr-10">
              {relation && <p className="text-[15px] font-medium text-accent">{relation}</p>}
              <h2 className="text-2xl leading-tight font-semibold tracking-tight break-words">{person.name}</h2>
              <p className="mt-1 text-[15px] text-muted">{birth || person.label || "No dates yet"}</p>
              {!person.isLiving && person.label && birth && <p className="text-[15px] text-muted">{person.label}</p>}
            </div>
          </div>

          <div className="mt-5 flex gap-2">
            <Link href={`/people/${person.id}`} onClick={() => opening.set(person)} className={TILE}>
              <PersonIcon size={22} />
              Profile
            </Link>
            {person.id !== focusId && (
              <button type="button" onClick={() => onFocus(person.id)} className={TILE}>
                <FocusIcon size={22} />
                Focus
              </button>
            )}
            <button type="button" onClick={onConnect} className={TILE}>
              <PathIcon size={22} />
              Related
            </button>
            {canEdit && (
              <Link href={`/people/${person.id}/edit`} className={TILE}>
                <EditIcon size={22} />
                Edit
              </Link>
            )}
          </div>

          {groups.map(([label, ids]) =>
            ids.length ? (
              <section key={label} className="mt-5">
                <h3 className="mb-1 text-[15px] font-medium text-muted">{label}</h3>
                <ul className="flex flex-col">
                  {ids.map((id) => {
                    const p = byId.get(id);
                    if (!p) return null;
                    return (
                      <li key={id}>
                        <button
                          type="button"
                          onClick={() => onSelect(id)}
                          className="press -mx-2 flex w-[calc(100%+16px)] cursor-pointer items-center gap-3 rounded-2xl px-2 py-1.5 text-left hover:bg-ink/6"
                        >
                          <Avatar name={p.name} photoUrl={p.photoUrl} size={38} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-base font-medium">{p.name}</span>
                            {p.label && <span className="block text-[13px] text-muted">{p.label}</span>}
                          </span>
                          <ChevronIcon size={16} className="shrink-0 text-muted" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null,
          )}

          {canEdit && (
            <section className="mt-5">
              <h3 className="mb-2 text-[15px] font-medium text-muted">Add a relative</h3>
              <div className="grid grid-cols-2 gap-2">
                {["parent", "partner", "child", "sibling"].map((r) => (
                  <Link
                    key={r}
                    href={`/people/new?relation=${r}&of=${person.id}`}
                    className="press flex h-11 items-center justify-center rounded-full bg-ink/6 text-[15px] font-medium hover:bg-ink/10"
                  >
                    {capital(r)}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </aside>
  );
}
