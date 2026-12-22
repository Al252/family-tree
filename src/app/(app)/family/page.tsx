import Link from "next/link";
import { Suspense } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { CreateBranchForm } from "@/components/family/CreateBranchForm";
import { requirePageUser } from "@/server/auth";
import { leadersOf, loadBranches } from "@/server/governance";
import { settleDueSuccessions } from "@/server/succession";
import { familyAccounts } from "@/server/members";
import { getTree, loadGraph } from "@/server/tree";

export const metadata = { title: "Family heads" };

async function Content() {
  const me = await requirePageUser();
  const tree = await getTree();
  await settleDueSuccessions(tree.id);
  const { list, graph } = await loadBranches(tree.id);
  const accounts = await familyAccounts(tree.id);
  const nameOfUser = (id: string | null) => accounts.find((a) => a.id === id)?.name ?? null;
  const pending = list.length
    ? await db
        .select({ branchId: schema.changeRequests.branchId })
        .from(schema.changeRequests)
        .where(and(eq(schema.changeRequests.status, "pending"), inArray(schema.changeRequests.branchId, list.map((b) => b.id))))
    : [];
  const open = list.length
    ? await db
        .select({ branchId: schema.successions.branchId })
        .from(schema.successions)
        .where(and(inArray(schema.successions.status, ["voting", "awaiting_heads"]), inArray(schema.successions.branchId, list.map((b) => b.id))))
    : [];

  // Outer branches first, then the ones nested inside them.
  const sorted = [...list].sort((a, b) => b.members.size - a.members.size);
  const depth = (b: (typeof list)[number]) => list.filter((o) => o.id !== b.id && o.members.has(b.rootPersonId)).length;
  const canCreate = me.role === "owner" || list.some((b) => leadersOf(b).includes(me.id));
  const data = canCreate ? await loadGraph(tree.id) : null;

  return (
    <>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        A branch is an ancestor with their partners and all their descendants. Its family head, and a second they choose, approve
        edits to anyone in it. Heads of a bigger branch can also approve edits in the smaller branches inside it.
      </p>

      {!me.personId && (
        <div className="card mt-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">Link your account to yourself on the tree to take part in your branch.</p>
          <Link href="/me" className="btn-primary">
            Find yourself
          </Link>
        </div>
      )}

      <section className="mt-6 flex flex-col gap-3">
        {sorted.length === 0 && <div className="card p-6 text-sm text-muted">No branches yet. Everyone with editor access can edit anyone directly.</div>}
        {sorted.map((b) => {
          const root = graph.people.get(b.rootPersonId);
          const head = nameOfUser(b.headUserId);
          const second = nameOfUser(b.secondUserId);
          const n = pending.filter((p) => p.branchId === b.id).length;
          const mine = leadersOf(b).includes(me.id);
          // Open the head's own profile, which carries this branch's options (one standard profile everywhere).
          const headPerson = accounts.find((a) => a.id === b.headUserId)?.personId;
          return (
            <Link
              key={b.id}
              href={headPerson ? `/people/${headPerson}` : `/family/${b.id}`}
              className="card flex flex-col gap-1 p-5 hover:border-accent/50"
              style={{ marginLeft: `${Math.min(depth(b), 4) * 24}px` }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold">{root?.name ?? "Unknown"} branch</h2>
                <div className="flex flex-wrap gap-2 text-xs">
                  {mine && <span className="rounded-full bg-accent-soft px-2 py-0.5 font-medium text-accent-strong">You lead this</span>}
                  {n > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">{n} waiting for approval</span>}
                  {open.some((o) => o.branchId === b.id) && <span className="rounded-full bg-sky-50 px-2 py-0.5 font-medium text-sky-800">Change of head under way</span>}
                </div>
              </div>
              <p className="text-sm text-muted">
                {b.members.size} {b.members.size === 1 ? "person" : "people"} · Head: {head ?? "nobody yet"}
                {second && ` · Second: ${second}`}
              </p>
            </Link>
          );
        })}
      </section>

      {canCreate && data && (
        <section className="card mt-8 p-6">
          <h2 className="mb-3 text-lg font-semibold">Create a branch</h2>
          <CreateBranchForm
            people={data.people
              .filter((p) => !list.some((b) => b.rootPersonId === p.id))
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => ({ id: p.id, name: p.name, label: p.label }))}
            accounts={accounts
              .filter((a) => a.personId && a.role !== "viewer")
              .map((a) => ({ id: a.id, name: a.name, personName: graph.people.get(a.personId!)?.name ?? null }))}
          />
        </section>
      )}
    </>
  );
}

export default function FamilyPage() {
  return (
    <main className="mx-auto w-full max-w-4xl p-4 md:p-8">
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Family heads</h1>
      <Suspense fallback={<p className="mt-6 text-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
