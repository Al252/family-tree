import { Suspense } from "react";
import { HoppingBird } from "@/components/PageHero";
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
      <h1 className="font-display text-[32px] leading-tight text-balance md:text-[40px]">{title}</h1>
      <div className="card mt-20 px-5 pb-6 md:px-8 md:pb-8">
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
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="me" value="1" defaultChecked={addingMe || !data.people.length} className="h-4 w-4 accent-[var(--color-accent)]" />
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
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <Suspense fallback={<HoppingBird />}>
        <NewPersonContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
