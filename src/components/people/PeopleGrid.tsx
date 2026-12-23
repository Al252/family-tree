"use client";

import Link from "next/link";
import { ViewTransition, startTransition, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { SearchIcon } from "@/components/icons";
import { Empty } from "@/components/PageHeader";
import { Segmented } from "@/components/Segmented";
import { fold } from "@/lib/find";
import { opening } from "@/lib/opening";

export interface Listed {
  id: string;
  name: string;
  label: string;
  photoUrl: string | null;
  birthYear: number | null;
  relation: string | null;
}

/** Everyone, filtered as you type. Portraits glide to their new places when the order changes. */
export function PeopleGrid({ people, q, matches }: { people: Listed[]; q: string; /** Closest first, from the server, which also knows near spellings. */ matches: string[] }) {
  const [text, setText] = useState(q);
  const [shownFor, setShownFor] = useState(q);
  const [sort, setSort] = useState<"name" | "age">("name");

  const term = fold(shownFor.trim());
  const byId = new Map(people.map((p) => [p.id, p]));
  const shown =
    term && term === fold(q.trim())
      ? matches.map((id) => byId.get(id)).filter((p): p is Listed => !!p)
      : people
          .filter((p) => !term || fold(p.name).includes(term) || (p.relation && fold(p.relation).includes(term)))
          .sort((a, b) => (sort === "age" ? (a.birthYear ?? 9999) - (b.birthYear ?? 9999) : 0) || a.name.localeCompare(b.name));
  const glide = people.length <= 150;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <form action="/people" role="search" className="relative min-w-60 flex-1 md:max-w-md">
          <label htmlFor="people-q" className="sr-only">
            Search by name
          </label>
          <SearchIcon size={19} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted" />
          <input
            id="people-q"
            name="q"
            type="search"
            autoComplete="off"
            value={text}
            placeholder="Search by name"
            onChange={(e) => {
              const v = e.target.value;
              setText(v);
              startTransition(() => setShownFor(v));
            }}
            className="field !rounded-full !pl-11"
          />
        </form>
        <Segmented
          label="Order"
          options={[
            { id: "name", label: "By name" },
            { id: "age", label: "Oldest first" },
          ]}
          value={sort}
          onChange={(v) => startTransition(() => setSort(v))}
        />
      </div>
      {shown.length ? (
        <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 md:gap-x-5 md:gap-y-10 lg:grid-cols-5">
          {shown.map((p) => {
            const card = (
              <li className="min-w-0">
                <Link href={`/people/${p.id}`} onClick={() => opening.set(p)} className="press group flex flex-col items-center rounded-[22px] p-2 text-center">
                  <ViewTransition name={`face-${p.id}`} share="morph" default="none">
                    <span className="rounded-full shadow-[0_8px_24px_rgb(0_0_0/0.1)] transition-transform duration-500 ease-spring group-hover:scale-105">
                      <Avatar name={p.name} photoUrl={p.photoUrl} size={116} />
                    </span>
                  </ViewTransition>
                  <span className="mt-4 text-[17px] leading-tight font-medium tracking-tight text-balance">{p.name}</span>
                  <span className="mt-1 text-sm text-muted">{p.label || "No dates yet"}</span>
                  {p.relation && <span className="text-sm text-accent">{p.relation}</span>}
                </Link>
              </li>
            );
            return glide ? (
              <ViewTransition key={p.id} default="none" update="auto">
                {card}
              </ViewTransition>
            ) : (
              <div key={p.id} className="contents">
                {card}
              </div>
            );
          })}
        </ul>
      ) : (
        <Empty title={term ? `Nobody matches “${shownFor.trim()}”` : "No one here yet"}>
          {term ? (
            term === fold(q.trim()) ? (
              "Try part of a name, or a different spelling."
            ) : (
              "Press Enter to look for similar spellings."
            )
          ) : (
            <Link className="link" href="/people/new">
              Add the first person
            </Link>
          )}
        </Empty>
      )}
    </>
  );
}
