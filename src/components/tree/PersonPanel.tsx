"use client";

import Link from "next/link";
import { Avatar } from "@/components/Avatar";
import { CloseIcon, PathIcon } from "@/components/icons";
import { birdFor } from "@/lib/birds";
import { kinship } from "@/lib/kinship";
import type { FamilyGraph } from "@/lib/tree-layout";
import type { CanvasPerson } from "./TreeCanvas";

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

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
  sheetOpen,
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
  sheetOpen: boolean;
  canEdit: boolean;
}) {
  const look = birdFor(person.name);
  const toMe = meId && meId !== person.id ? kinship(graph, meId, person.id) : null;
  const toFocus = !toMe && focusId && focusId !== person.id ? kinship(graph, focusId, person.id) : null;
  const sticker =
    person.id === meId ? "This is you" : toMe ? `Your ${toMe}` : toFocus ? `${capital(toFocus)} of ${byId.get(focusId!)?.name}` : null;
  const groups: [string, string[]][] = [
    ["Parents", graph.parents(person.id)],
    ["Partners", graph.partners(person.id)],
    ["Children", graph.children(person.id)],
    ["Siblings", graph.siblings(person.id)],
  ];
  const birth = [person.birthText && `Born ${person.birthText}`, person.birthPlace].filter(Boolean).join(" · ");

  return (
    <aside
      data-no-pan
      aria-label={`${person.name} details`}
      className={`${sheetOpen ? "" : "max-lg:hidden"} pop-in fixed inset-x-0 bottom-16 z-30 max-h-[50dvh] flex cursor-auto touch-auto flex-col overflow-hidden rounded-t-[32px] bg-surface shadow-[0_-8px_30px_rgba(10,40,30,0.25)] select-text md:bottom-0 lg:absolute lg:inset-x-auto lg:top-4 lg:right-4 lg:bottom-auto lg:max-h-[calc(100%-32px)] lg:w-[340px] lg:rounded-[32px] lg:shadow-[0_10px_40px_rgba(10,40,30,0.3)]`}
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain">
        <div className="relative px-5 pt-5 pb-9" style={{ background: look.field }}>
          <button
            type="button"
            aria-label="Close details"
            onClick={onClose}
            className="absolute top-3 right-3 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/70 text-ink hover:bg-white"
          >
            <CloseIcon />
          </button>
          <div className="blinks hop-on-hover flex items-end gap-3 pr-10">
            <span className="hop-target rounded-full ring-4 ring-white/70">
              <Avatar key={person.id} name={person.name} photoUrl={person.photoUrl} size={84} living={person.isLiving} />
            </span>
            {sticker && <p className="chip mb-1 -rotate-3 rounded-2xl bg-white text-ink">{sticker}</p>}
          </div>
          <svg viewBox="0 0 340 24" preserveAspectRatio="none" className="absolute inset-x-0 -bottom-px h-5 w-full" aria-hidden="true">
            <path d="M0 24V12C70 -4 130 2 190 10S300 20 340 6V24Z" fill="var(--color-surface)" />
          </svg>
        </div>
        <div className="px-5 pb-5">
          <h2 className="font-display text-[26px] leading-tight break-words">{person.name}</h2>
          <p className="mt-1 text-[15px] text-muted">{birth || person.label || "No dates yet"}</p>
          {!person.isLiving && person.label && birth && <p className="text-[15px] text-muted">{person.label}</p>}

          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Link href={`/people/${person.id}`} className="btn-primary px-2">
              Profile
            </Link>
            {person.id !== focusId ? (
              <button type="button" onClick={() => onFocus(person.id)} className="btn-secondary px-2">
                Centre here
              </button>
            ) : canEdit ? (
              <Link href={`/people/${person.id}/edit`} className="btn-secondary px-2">
                Edit
              </Link>
            ) : null}
            <button type="button" onClick={onConnect} className="btn-sun col-span-2 px-2">
              <PathIcon size={20} />
              {meId && meId !== person.id ? "How are we related?" : "Find how they’re related to…"}
            </button>
          </div>

          {canEdit && (
            <div className="mt-5">
              <h3 className="mb-2 text-[15px] font-extrabold">Add a relative</h3>
              <div className="grid grid-cols-4 gap-1.5">
                {["parent", "partner", "child", "sibling"].map((r) => (
                  <Link
                    key={r}
                    href={`/people/new?relation=${r}&of=${person.id}`}
                    className="flex flex-col items-center rounded-2xl bg-accent-soft py-2 text-[13px] font-extrabold text-accent-strong transition-transform duration-200 ease-spring hover:-translate-y-1 hover:bg-accent-tint"
                  >
                    <svg viewBox="0 0 24 28" width="22" aria-hidden="true">
                      <path
                        d="M12 1C18 1 22 10 22 17C22 24 18 27 12 27S2 24 2 17C2 10 6 1 12 1Z"
                        fill="#fff"
                        stroke="var(--color-accent)"
                        strokeWidth="2"
                      />
                      <path d="M12 12v9M7.5 16.5h9" stroke="var(--color-accent)" strokeWidth="2.6" strokeLinecap="round" />
                    </svg>
                    {capital(r)}
                  </Link>
                ))}
              </div>
            </div>
          )}

          {groups.some(([, ids]) => ids.length) && (
            <dl className="mt-5 flex flex-col gap-3">
              {groups.map(([label, ids]) =>
                ids.length ? (
                  <div key={label}>
                    <dt className="mb-0.5 text-[15px] font-extrabold">{label}</dt>
                    <dd className="flex flex-col">
                      {ids.map((id) => {
                        const p = byId.get(id);
                        if (!p) return null;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onSelect(id)}
                            className="hop-on-hover -mx-2 flex cursor-pointer items-center gap-2.5 rounded-2xl px-2 py-1.5 text-left hover:bg-ground"
                          >
                            <span className="hop-target">
                              <Avatar name={p.name} photoUrl={p.photoUrl} size={36} living={p.isLiving} />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[15px] font-bold">{p.name}</span>
                            <span className="shrink-0 text-[13px] text-muted">{p.label}</span>
                          </button>
                        );
                      })}
                    </dd>
                  </div>
                ) : null,
              )}
            </dl>
          )}
        </div>
      </div>
    </aside>
  );
}
