import Link from "next/link";
import { Suspense } from "react";
import { HoppingBird, PageHero } from "@/components/PageHero";
import { and, eq } from "drizzle-orm";
import { unlinkMe } from "@/app/actions/family";
import { Avatar } from "@/components/Avatar";
import { PickMe } from "@/components/family/PickMe";
import { db, schema } from "@/db";
import { requirePageUser } from "@/server/auth";
import { familyAccounts } from "@/server/members";
import { getTree, loadGraph } from "@/server/tree";

export const metadata = { title: "You on the tree" };

async function Content() {
  const me = await requirePageUser();
  const tree = await getTree();
  const data = await loadGraph(tree.id);
  const mine = me.personId ? data.people.find((p) => p.id === me.personId) : null;
  const [waiting] = await db
    .select({ personId: schema.changeRequests.personId })
    .from(schema.changeRequests)
    .where(
      and(
        eq(schema.changeRequests.requestedBy, me.id),
        eq(schema.changeRequests.kind, "linkAccount"),
        eq(schema.changeRequests.status, "pending"),
      ),
    )
    .limit(1);

  if (mine) {
    return (
      <div className="card mt-6 flex flex-col gap-4 p-6">
        <div className="flex items-center gap-4">
          <Avatar name={mine.name} photoUrl={mine.photoUrl} size={88} />
          <div>
            <p className="text-sm text-muted">Your account is linked to</p>
            <p className="font-display text-xl">{mine.name}</p>
            {mine.label && <p className="text-sm text-muted">{mine.label}</p>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/people/${mine.id}`} className="btn-primary">
            Your profile
          </Link>
          <Link href={`/tree?focus=${mine.id}`} className="btn-secondary">
            You in the tree
          </Link>
          <form action={unlinkMe}>
            <button className="btn-outline">That’s not me</button>
          </form>
        </div>
      </div>
    );
  }

  const linked = await familyAccounts(tree.id);
  const taken = new Set(linked.map((l) => l.personId));
  const waitingName = waiting?.personId ? data.people.find((p) => p.id === waiting.personId)?.name : null;
  return (
    <div className="mt-6 flex flex-col gap-6">
      {waitingName && (
        <p className="card p-4 text-sm">
          Your request to be linked to <span className="font-semibold">{waitingName}</span> is waiting for the family head’s approval.
        </p>
      )}
      {data.people.length > 0 && (
        <section className="card p-6">
          <PickMe
            people={data.people
              .map((p) => ({ id: p.id, name: p.name, label: p.label, taken: taken.has(p.id) }))
              .sort((a, b) => a.name.localeCompare(b.name))}
          />
        </section>
      )}
      <section className="card p-6">
        <h2 className="font-display text-[22px] leading-tight">Not on the tree yet?</h2>
        <p className="mt-1 text-sm text-muted">
          Add yourself as someone’s child, partner, parent or sibling from their profile, or start fresh here. You’ll be linked to the new
          person.
        </p>
        <Link href="/people/new?me=1" className="btn-primary mt-4">
          Add myself
        </Link>
      </section>
    </div>
  );
}

export default function MePage() {
  return (
    <main>
      <PageHero title="Which bird are you?" field="lilac" birds={["Who am I", "Mirror", "Me too"]}>
        <p>Linking your account to yourself lets you take part in your branch: approving edits as a family head, or voting for one.</p>
      </PageHero>
      <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-10 md:px-8">
        <Suspense fallback={<HoppingBird />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}
