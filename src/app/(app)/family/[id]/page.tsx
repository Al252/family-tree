import { Suspense } from "react";
import { HoppingBird } from "@/components/PageHero";
import { notFound, redirect } from "next/navigation";
import { BranchPanel } from "@/components/family/BranchPanel";
import { requirePageUser } from "@/server/auth";
import { loadBranches } from "@/server/governance";
import { familyAccounts } from "@/server/members";
import { getTree } from "@/server/tree";

export const metadata = { title: "Branch" };

async function Content({ params }: { params: PageProps<"/family/[id]">["params"] }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  await requirePageUser();
  const tree = await getTree();
  const { list } = await loadBranches(tree.id);
  const b = list.find((x) => x.id === id);
  if (!b) notFound();
  // A branch's options live on its head's profile, so there is one standard profile wherever it is opened from.
  const headPerson = b.headUserId ? (await familyAccounts(tree.id)).find((a) => a.id === b.headUserId)?.personId : null;
  if (headPerson) redirect(`/people/${headPerson}`);
  return <BranchPanel branchId={b.id} />;
}

export default function BranchPage(props: PageProps<"/family/[id]">) {
  return (
    <main className="mx-auto w-full max-w-4xl p-4 md:p-8">
      <Suspense fallback={<HoppingBird />}>
        <Content params={props.params} />
      </Suspense>
    </main>
  );
}
