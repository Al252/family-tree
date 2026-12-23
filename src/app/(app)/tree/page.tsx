import Link from "next/link";
import { Suspense } from "react";
import { switchFamily } from "@/app/actions/join";
import { RunButton } from "@/components/family/RunButton";
import { TreeCanvas } from "@/components/tree/TreeCanvas";
import { FamilyGraph, type TreeView } from "@/lib/tree-layout";
import { hasRole, requirePageUser } from "@/server/auth";
import { myFamilies } from "@/server/members";
import { getTree, loadGraph } from "@/server/tree";

export const metadata = { title: "Tree" };

const VIEWS: TreeView[] = ["everyone", "ancestors", "descendants", "hourglass"];

async function TreeContent({ searchParams }: { searchParams: PageProps<"/tree">["searchParams"] }) {
  const sp = await searchParams;
  const tree = await getTree();
  const data = await loadGraph(tree.id);
  const me = await requirePageUser();
  const canEdit = hasRole(me, "editor");

  if (!data.people.length) {
    const others = (await myFamilies(me.id)).filter((f) => f.people);
    return <EmptyTree canEdit={canEdit} name={tree.name} others={others.map((f) => ({ id: f.tree.id, name: f.tree.name, people: f.people! }))} />;
  }

  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const ids = new Set(data.people.map((p) => p.id));
  const graph = new FamilyGraph(data.people, data.families);
  const requested = one(sp.focus);
  const focus = requested && ids.has(requested) ? requested : null;
  // Fallback for focused views: whoever has the most close relatives, a good middle of the tree.
  const defaultFocus = data.people
    .map((p) => ({ id: p.id, n: graph.parents(p.id).length + graph.children(p.id).length + graph.partners(p.id).length }))
    .sort((a, b) => b.n - a.n)[0].id;
  const asked = one(sp.view) as TreeView;
  const view: TreeView = VIEWS.includes(asked) ? (asked === "everyone" || focus ? asked : "everyone") : focus ? "hourglass" : "everyone";
  const selected = one(sp.selected);
  const added = one(sp.new);
  const gen = Math.min(10, Math.max(1, Number(one(sp.gen)) || 3));

  return (
    <TreeCanvas
      key={`${data.people.length}-${data.families.length}-${focus ?? "all"}-${view}`}
      people={data.people}
      families={data.families}
      initialFocus={focus}
      initialView={view}
      initialSelected={selected && ids.has(selected) ? selected : null}
      initialDepth={gen}
      defaultFocus={defaultFocus}
      familyName={tree.name}
      meId={me.personId}
      arrived={added && ids.has(added) ? added : null}
      thisYear={new Date().getUTCFullYear()}
      canEdit={canEdit}
    />
  );
}

function EmptyTree({ canEdit, name, others }: { canEdit: boolean; name: string; others: { id: string; name: string; people: number }[] }) {
  return (
    <div className="tree-ground flex flex-1 flex-col items-center justify-center gap-10 p-5">
      {others.length > 0 && (
        <div className="card w-full max-w-lg p-6">
          <h2 className="font-semibold">Looking for another family?</h2>
          <p className="mt-1 text-sm text-muted">You’re in “{name}”, which is empty. You also belong to:</p>
          <ul className="mt-2 flex flex-col divide-y divide-line">
            {others.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span>
                  <span className="font-semibold">{f.name}</span>
                  <span className="text-muted"> · {f.people} {f.people === 1 ? "person" : "people"}</span>
                </span>
                <RunButton action={switchFamily.bind(null, f.id)} label="Open" className="btn-secondary h-10 px-4" />
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="rise max-w-xl text-center">
        {!canEdit ? (
          <>
            <h1 className="title-1">No one here yet</h1>
            <p className="mt-4 text-[17px] leading-relaxed text-muted">The tree is empty. Once an editor adds people, they’ll appear here.</p>
          </>
        ) : (
          <>
            <h1 className="title-1">Start your family tree</h1>
            <p className="mt-4 text-[17px] leading-relaxed text-muted">
              Begin with yourself and add parents, partners and children from there, or bring in a GEDCOM file from Ancestry, MyHeritage, FamilySearch or another program.
            </p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/people/new" className="btn-primary">
                Start with yourself
              </Link>
              <Link href="/import" className="btn-secondary">
                Import a GEDCOM file
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function TreePage(props: PageProps<"/tree">) {
  return (
    <Suspense fallback={<div role="status" aria-label="Loading" className="tree-ground flex-1" />}>
      <TreeContent searchParams={props.searchParams} />
    </Suspense>
  );
}
