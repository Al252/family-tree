/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Suspense } from "react";
import { Bird } from "@/components/Bird";
import { EmptyNest, HoppingBird, PageHero } from "@/components/PageHero";
import { birdFor } from "@/lib/birds";
import { getTree, loadGraph, searchPeople } from "@/server/tree";

export const metadata = { title: "People" };

async function PeopleList({ searchParams }: { searchParams: PageProps<"/people">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const tree = await getTree();
  const [ids, data] = await Promise.all([searchPeople(tree.id, q), loadGraph(tree.id)]);
  const byId = new Map(data.people.map((p) => [p.id, p]));
  const rows = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);

  const years = data.people.map((p) => p.birthText?.match(/\b\d{4}\b/)?.[0]).filter((y): y is string => !!y).sort();
  const n = data.people.length;

  return (
    <>
      <PageHero title={q ? `Looking for “${q}”` : "The whole flock"} field="sky" birds={["Pip", "Wren at the window", "Uncle Heron"]} wide>
        <p>
          {q
            ? `${rows.length} ${rows.length === 1 ? "match" : "matches"}, closest first`
            : `${n} ${n === 1 ? "person" : "people"} in the tree${years.length > 1 && years[0] !== years.at(-1) ? `, born from ${years[0]} to ${years.at(-1)}` : ""}`}
        </p>
      </PageHero>
      <div className="mx-auto w-full max-w-6xl p-4 md:px-8 md:pb-12">
        <form action="/people" role="search" className="flex max-w-lg gap-2">
          <label htmlFor="people-q" className="sr-only">
            Search by name
          </label>
          <input id="people-q" name="q" defaultValue={q} placeholder="Search by name" className="field" type="search" />
          <button className="btn-primary">Search</button>
        </form>
        {rows.length ? (
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-4 xl:grid-cols-5">
            {rows.map((p) => {
              const look = birdFor(p.name);
              return (
                <li key={p.id}>
                  <Link
                    href={`/people/${p.id}`}
                    className="hop-on-hover group flex h-full flex-col overflow-hidden rounded-[28px] transition-transform duration-300 ease-spring hover:-translate-y-1.5"
                    style={{ background: look.tint }}
                  >
                    <span className="relative flex h-32 items-end justify-center overflow-hidden md:h-36" style={{ background: look.field }}>
                      {p.photoUrl ? (
                        <img src={p.photoUrl} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-106" />
                      ) : (
                        <>
                          <span aria-hidden="true" className="absolute -inset-x-4 bottom-0 h-3 rounded-full bg-wood" />
                          <span className="hop-target relative mb-2 origin-bottom">
                            <Bird name={p.name} size={104} plain={!p.isLiving} />
                          </span>
                        </>
                      )}
                    </span>
                    <span className="flex flex-1 flex-col px-4 pt-3 pb-4">
                      <span className="text-[17px] leading-tight font-extrabold">{p.name}</span>
                      <span className="mt-1 text-sm font-semibold text-ink-2">{[p.label, p.birthPlace].filter(Boolean).join(" · ") || "No dates yet"}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-6">
            {q ? (
              <EmptyNest bird="Lost sparrow" title={`No “${q}” in this tree`}>
                Try part of a name, or a different spelling.
              </EmptyNest>
            ) : (
              <EmptyNest bird="First egg of the nest" title="No one here yet">
                <Link className="link" href="/people/new">
                  Add the first person
                </Link>
              </EmptyNest>
            )}
          </div>
        )}
      </div>
    </>
  );
}

export default function PeoplePage(props: PageProps<"/people">) {
  return (
    <main>
      <Suspense fallback={<HoppingBird />}>
        <PeopleList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
