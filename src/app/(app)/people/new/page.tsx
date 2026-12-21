import { Suspense } from "react";
import { ViewOnlyNotice } from "@/components/account/ViewOnly";
import { hasRole, requirePageUser } from "@/server/auth";
import { notFound } from "next/navigation";
import { createPerson } from "@/app/actions/people";
import { EMPTY_PERSON, PersonForm } from "@/components/people/PersonForm";
import { FamilyGraph } from "@/lib/tree-layout";
import { RELATIONS, type Relation } from "@/server/relations";
import { getTree, loadGraph } from "@/server/tree";

export const metadata = { title: "Add person" };

const TITLES: Record<Relation, string> = {
  parent: "Add a parent",
  child: "Add a child",
  partner: "Add a partner",
  sibling: "Add a sibling",
};

async function NewPersonContent({ searchParams }: { searchParams: PageProps<"/people/new">["searchParams"] }) {
  if (!hasRole(await requirePageUser(), "editor")) return <ViewOnlyNotice />;
  const sp = await searchParams;
  const relation = typeof sp.relation === "string" && RELATIONS.includes(sp.relation as Relation) ? (sp.relation as Relation) : null;
  const of = typeof sp.of === "string" ? sp.of : null;
  const tree = await getTree();
  const data = await loadGraph(tree.id);
  const anchor = of ? data.people.find((p) => p.id === of) : undefined;
  if (of && !anchor) notFound();

  const graph = new FamilyGraph(data.people, data.families);
  const nameOf = (id: string | null) => (id ? data.people.find((p) => p.id === id)?.name ?? "Unknown" : null);

  let familyChoices: { id: string; label: string }[] | undefined;
  if (relation === "child" && anchor) {
    familyChoices = graph.partnerFamilies(anchor.id).map((f) => {
      const other = f.partner1Id === anchor.id ? f.partner2Id : f.partner1Id;
      return { id: f.id, label: other ? `with ${nameOf(other)}` : "Other parent unknown" };
    });
  }

  // Sensible defaults for a new relative.
  const initial = { ...EMPTY_PERSON };
  if (anchor && (relation === "child" || relation === "sibling")) {
    initial.surname = data.people.find((p) => p.id === anchor.id)?.name.split(" ").slice(-1)[0] ?? "";
  }

  const title = relation && anchor ? `${TITLES[relation]} for ${anchor.name}` : data.people.length ? "Add a person" : "Start with yourself";
  const existing = anchor
    ? data.people
        .filter((p) => p.id !== anchor.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({ id: p.id, name: p.name, label: p.label }))
    : undefined;

  return (
    <>
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">{title}</h1>
      <div className="card mt-6 p-5 md:p-8">
        <PersonForm
          action={createPerson}
          initial={initial}
          submitLabel={relation ? "Add to tree" : "Save"}
          hidden={relation && anchor ? { relation, of: anchor.id } : undefined}
          existing={existing}
          familyChoices={familyChoices}
          cancelHref={anchor ? `/tree?focus=${anchor.id}` : "/tree"}
        />
      </div>
    </>
  );
}

export default function NewPersonPage(props: PageProps<"/people/new">) {
  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <NewPersonContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
