import Link from "next/link";
import { Suspense } from "react";
import { TreeCanvas } from "@/components/tree/TreeCanvas";
import { FamilyGraph, type TreeView } from "@/lib/tree-layout";
import { hasRole, requirePageUser } from "@/server/auth";
import { getTree, loadGraph } from "@/server/tree";

export const metadata = { title: "Tree" };

const VIEWS: TreeView[] = ["everyone", "ancestors", "descendants", "hourglass"];

async function TreeContent({ searchParams }: { searchParams: PageProps<"/tree">["searchParams"] }) {
  const sp = await searchParams;
  const tree = await getTree();
  const data = await loadGraph(tree.id);
  const canEdit = hasRole(await requirePageUser(), "editor");

  if (!data.people.length) return <EmptyTree canEdit={canEdit} />;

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
      canEdit={canEdit}
    />
  );
}

function EmptyTree({ canEdit }: { canEdit: boolean }) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="card max-w-lg p-8 text-center">
        {!canEdit ? (
          <>
            <h1 className="font-display text-3xl font-semibold">No one here yet</h1>
            <p className="mt-3 text-muted">The tree is empty. Once an editor adds people, they’ll appear here.</p>
          </>
        ) : (
        <>
        <h1 className="font-display text-3xl font-semibold">Start your family tree</h1>
        <p className="mt-3 text-muted">
          Begin with yourself and add parents, partners and children from there, or bring in a GEDCOM file exported from
          Ancestry, MyHeritage, FamilySearch or another program.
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
    <Suspense fallback={<div className="p-6 text-muted">Loading tree…</div>}>
      <TreeContent searchParams={props.searchParams} />
    </Suspense>
  );
}
