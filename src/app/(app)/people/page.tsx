import Link from "next/link";
import { Suspense } from "react";
import { Avatar } from "@/components/Avatar";
import { getTree, loadGraph, searchPeople } from "@/server/tree";

export const metadata = { title: "People" };

async function PeopleList({ searchParams }: { searchParams: PageProps<"/people">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const tree = await getTree();
  const [ids, data] = await Promise.all([searchPeople(tree.id, q), loadGraph(tree.id)]);
  const byId = new Map(data.people.map((p) => [p.id, p]));
  const rows = ids.map((id) => byId.get(id)).filter((p): p is NonNullable<typeof p> => !!p);

  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold md:text-[28px]">{q ? `Results for “${q}”` : "People"}</h1>
          <p className="mt-1 text-sm text-muted">
            {q ? `${rows.length} ${rows.length === 1 ? "match" : "matches"}, closest first` : `${data.people.length} ${data.people.length === 1 ? "person" : "people"} in the tree`}
          </p>
        </div>
        <form action="/people" role="search" className="ml-auto flex gap-2">
          <label htmlFor="people-q" className="sr-only">
            Search by name
          </label>
          <input id="people-q" name="q" defaultValue={q} placeholder="Search by name" className="field w-56" type="search" />
          <button className="btn-secondary">Search</button>
        </form>
      </div>
      {rows.length ? (
        <ul className="card mt-6 divide-y divide-line">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/people/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-ground">
                <Avatar name={p.name} photoUrl={p.photoUrl} tone={p.isLiving ? "green" : "warm"} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block truncate text-sm text-muted">{[p.label, p.birthPlace].filter(Boolean).join(" · ")}</span>
                </span>
                <span className="hidden text-sm text-accent sm:inline">View</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-6 p-8 text-center text-muted">
          {q ? (
            <>No one matches “{q}”. Try part of a name, or a different spelling.</>
          ) : (
            <>
              No one here yet. <Link className="link" href="/people/new">Add the first person</Link>.
            </>
          )}
        </div>
      )}
    </>
  );
}

export default function PeoplePage(props: PageProps<"/people">) {
  return (
    <main className="mx-auto w-full max-w-4xl p-4 md:p-8">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <PeopleList searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
