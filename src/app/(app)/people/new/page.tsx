import { Suspense } from "react";
import { Loading } from "@/components/PageHeader";
import { ViewOnlyNotice } from "@/components/account/ViewOnly";
import { hasRole, requirePageUser } from "@/server/auth";
import { notFound } from "next/navigation";
import { createPerson } from "@/app/actions/people";
import { PersonForm } from "@/components/people/PersonForm";
import { EMPTY_PERSON } from "@/lib/person-form";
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
  const me = await requirePageUser();
  if (!hasRole(me, "editor")) return <ViewOnlyNotice />;
  const sp = await searchParams;
  const addingMe = sp.me === "1";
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

  const title =
    addingMe && !relation ? "Add yourself" : relation && anchor ? `${TITLES[relation]} for ${anchor.name}` : data.people.length ? "Add a person" : "Start with yourself";
  if (addingMe && !initial.givenName) {
    const parts = me.name.trim().split(/\s+/);
    initial.givenName = parts.length > 1 ? parts.slice(0, -1).join(" ") : parts[0] ?? "";
    if (parts.length > 1 && !initial.surname) initial.surname = parts.at(-1)!;
  }
  const existing = anchor
    ? data.people
        .filter((p) => p.id !== anchor.id)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => ({ id: p.id, name: p.name, label: p.label }))
    : undefined;

  return (
    <>
      <h1 className="title-1 text-center">{title}</h1>
      <div className="mt-8">
        <PersonForm
          action={createPerson}
          initial={initial}
          submitLabel={relation ? "Add to tree" : "Save"}
          hidden={relation && anchor ? { relation, of: anchor.id } : undefined}
          existing={existing}
          familyChoices={familyChoices}
          cancelHref={anchor ? `/tree?focus=${anchor.id}` : "/tree"}
          extra={
            !me.personId ? (
              <label className="flex cursor-pointer flex-row-reverse items-center justify-between gap-4 rounded-2xl bg-surface p-4">
                <input type="checkbox" name="me" value="1" defaultChecked={addingMe || !data.people.length} />
                This is me: link this person to my account
              </label>
            ) : undefined
          }
        />
      </div>
    </>
  );
}

export default function NewPersonPage(props: PageProps<"/people/new">) {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pt-8 pb-16 md:px-8 md:pt-12">
      <Suspense fallback={<Loading />}>
        <NewPersonContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
