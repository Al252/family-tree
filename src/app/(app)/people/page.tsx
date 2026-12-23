import { Suspense } from "react";
import { Loading, Page, PageHeader } from "@/components/PageHeader";
import { PeopleGrid } from "@/components/people/PeopleGrid";
import { kinship } from "@/lib/kinship";
import { FamilyGraph } from "@/lib/tree-layout";
import { requirePageUser } from "@/server/auth";
import { getTree, loadGraph, searchPeople } from "@/server/tree";

export const metadata = { title: "People" };

async function PeopleList({ searchParams }: { searchParams: PageProps<"/people">["searchParams"] }) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const tree = await getTree();
  const me = (await requirePageUser()).personId;
  const [matches, data] = await Promise.all([q ? searchPeople(tree.id, q) : [], loadGraph(tree.id)]);
  const graph = new FamilyGraph(data.people, data.families);
  const people = data.people.map(({ id, name, label, photoUrl, birthYear }) => {
    const word = me && me !== id ? kinship(graph, me, id) : null;
    return { id, name, label, photoUrl, birthYear, relation: id === me ? "You" : word && `Your ${word}` };
  });
  const years = data.people.map((p) => p.birthYear).filter((y): y is number => !!y).sort((a, b) => a - b);
  const n = people.length;

  return (
    <>
      <PageHeader title="People">
        {n} {n === 1 ? "person" : "people"}
        {years.length > 1 && years[0] !== years.at(-1) ? `, born from ${years[0]} to ${years.at(-1)}` : ""}
      </PageHeader>
      <PeopleGrid key={q} people={people} q={q} matches={matches} />
    </>
  );
}

export default function PeoplePage(props: PageProps<"/people">) {
  return (
    <Page wide>
      <Suspense
        fallback={
          <>
            <PageHeader title="People" />
            <Loading />
          </>
        }
      >
        <PeopleList searchParams={props.searchParams} />
      </Suspense>
    </Page>
  );
}
