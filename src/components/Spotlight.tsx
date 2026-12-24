"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { searchData } from "@/app/actions/search";
import { findPeople } from "@/lib/find";
import { FamilyGraph } from "@/lib/tree-layout";
import { Avatar } from "./Avatar";
import { BoardIcon, PaletteIcon, PersonIcon, PhotoIcon, PlusIcon, SearchIcon, SettingsIcon, TransferIcon, TreeIcon } from "./icons";

/** Sent when someone is picked. The tree answers it by flying to them; anywhere else their profile opens. */
export const GO_TO = "family-tree:go-to";

const PLACES = [
  { label: "Add a person", href: "/people/new", Icon: PlusIcon, editors: true },
  { label: "Tree", href: "/tree", Icon: TreeIcon },
  { label: "Photos", href: "/photos", Icon: PhotoIcon },
  { label: "Message board", href: "/board", Icon: BoardIcon },
  { label: "Your place on the tree", href: "/me", Icon: PersonIcon },
  { label: "Import or export", href: "/import", Icon: TransferIcon },
  { label: "Change the background", href: "/settings#background", Icon: PaletteIcon },
  { label: "Settings", href: "/settings", Icon: SettingsIcon },
];

type Data = Awaited<ReturnType<typeof searchData>>;

export function Spotlight({ canAdd }: { canAdd: boolean }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const graph = useMemo(() => (data ? new FamilyGraph(data.people, data.families) : null), [data]);
  const people = useMemo(() => (graph && data ? findPeople(graph, q, data.meId) : []), [graph, data, q]);
  const places = PLACES.filter((p) => (canAdd || !p.editors) && (!q.trim() || p.label.toLowerCase().includes(q.trim().toLowerCase())));
  const count = people.length + places.length;

  const open = () => {
    if (dialog.current?.open) return;
    setQ("");
    setAt(0);
    setFailed(false);
    dialog.current?.showModal();
    // Fetched each time, so someone added a moment ago can be found.
    searchData().then(setData, () => setFailed(true));
  };
  const close = () => dialog.current?.close();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest?.("input, textarea, select, [contenteditable]");
      if (((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") || (e.key === "/" && !typing)) {
        e.preventDefault();
        open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const choose = (i: number) => {
    const person = people[i];
    const place = places[i - people.length];
    if (!person && !place) return;
    close();
    if (place) router.push(place.href);
    else if (window.dispatchEvent(new CustomEvent(GO_TO, { detail: person.id, cancelable: true }))) router.push(`/people/${person.id}`);
  };

  const row = (i: number) => ({
    id: `spot-${i}`,
    role: "option" as const,
    "aria-selected": i === at,
    onMouseMove: () => setAt(i),
    onClick: () => choose(i),
    className: `flex min-h-13 cursor-pointer items-center gap-3 rounded-2xl px-3 py-1.5 ${i === at ? "bg-ink/8" : ""}`,
  });

  return (
    <>
      <button
        type="button"
        onClick={open}
        aria-label="Search the family"
        className="press flex h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full text-ink-2 hover:bg-ink/6 xl:h-10 xl:w-48 xl:justify-start xl:bg-ink/6 xl:px-3.5"
      >
        <SearchIcon size={20} className="shrink-0 xl:size-[17px]" />
        <span className="text-[15px] max-xl:hidden">Search</span>
        <kbd className="ml-auto font-sans text-[13px] text-muted max-xl:hidden">⌘K</kbd>
      </button>
      <dialog
        ref={dialog}
        aria-label="Search the family"
        onClick={(e) => e.target === e.currentTarget && close()}
        className="glass mx-auto mt-[max(12px,12vh)] w-[min(600px,calc(100vw-24px))] overflow-hidden rounded-[28px] p-0 text-ink backdrop:bg-black/25 backdrop:[animation:fade_200ms] open:[animation:rise_340ms_var(--ease-out)]"
      >
        <div className="flex items-center gap-3 px-5">
          <SearchIcon size={22} className="shrink-0 text-muted" />
          <input
            role="combobox"
            aria-expanded
            aria-controls="spot-list"
            aria-activedescendant={count ? `spot-${at}` : undefined}
            aria-label="Name or relationship"
            autoFocus
            autoComplete="off"
            value={q}
            placeholder={data?.meId ? "A name, or “grandmother”" : "Search by name"}
            onChange={(e) => {
              setQ(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                if (count) setAt((at + (e.key === "ArrowDown" ? 1 : count - 1)) % count);
              } else if (e.key === "Enter") {
                e.preventDefault();
                choose(at);
              }
            }}
            className="h-16 min-w-0 flex-1 bg-transparent text-xl tracking-tight outline-none placeholder:text-muted"
          />
          <button type="button" onClick={close} className="press h-9 cursor-pointer rounded-full px-3 text-[15px] text-accent md:hidden">
            Cancel
          </button>
        </div>
        <ul id="spot-list" role="listbox" aria-label="Results" className="max-h-[min(460px,58vh)] overflow-y-auto border-t border-ink/8 p-2">
          {people.map((f, i) => {
            const p = graph!.people.get(f.id)!;
            return (
              <li key={f.id} {...row(i)}>
                <Avatar name={p.name} photoUrl={p.photoUrl} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">{p.name}</span>
                  <span className="block truncate text-sm text-muted">
                    {[f.id === data?.meId ? "You" : f.relation && `Your ${f.relation}`, p.label].filter(Boolean).join(" · ") || "No dates yet"}
                  </span>
                </span>
              </li>
            );
          })}
          {places.map((p, i) => (
            <li key={p.href} {...row(people.length + i)}>
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-ink/6 text-ink-2">
                <p.Icon size={20} />
              </span>
              <span className="text-base">{p.label}</span>
            </li>
          ))}
          {q.trim() && !people.length && (
            <li role="presentation" className="px-3 py-3 text-muted">
              {failed ? "The search didn’t load. Close it and try again." : data ? `Nobody matches “${q.trim()}”.` : "Looking…"}
            </li>
          )}
        </ul>
      </dialog>
    </>
  );
}
