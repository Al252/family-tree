import Link from "next/link";
import { Suspense } from "react";
import { HoppingBird, PageHero } from "@/components/PageHero";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { Avatar } from "@/components/Avatar";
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
        .where(
          and(
            eq(schema.changeRequests.status, "pending"),
            inArray(
              schema.changeRequests.branchId,
              list.map((b) => b.id),
            ),
          ),
        )
    : [];
  const open = list.length
    ? await db
        .select({ branchId: schema.successions.branchId })
        .from(schema.successions)
        .where(
          and(
            inArray(schema.successions.status, ["voting", "awaiting_heads"]),
            inArray(
              schema.successions.branchId,
              list.map((b) => b.id),
            ),
          ),
        )
    : [];

  // Outer branches first, then the ones nested inside them.
  const sorted = [...list].sort((a, b) => b.members.size - a.members.size);
  const depth = (b: (typeof list)[number]) => list.filter((o) => o.id !== b.id && o.members.has(b.rootPersonId)).length;
  const canCreate = me.role === "owner" || list.some((b) => leadersOf(b).includes(me.id));
  const data = canCreate ? await loadGraph(tree.id) : null;

  return (
    <>
      <p className="mt-1 max-w-2xl text-sm text-muted">
        A branch is an ancestor with their partners and all their descendants. Its family head, and a second they choose, approve edits to
        anyone in it. Heads of a bigger branch can also approve edits in the smaller branches inside it.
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
        {sorted.length === 0 && (
          <div className="card p-6 text-sm text-muted">No branches yet. Everyone with editor access can edit anyone directly.</div>
        )}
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
              className="hop-on-hover card flex items-center gap-4 p-4 transition-transform duration-300 ease-spring hover:-translate-y-1 hover:border-accent md:p-5"
              style={{ marginLeft: `${Math.min(depth(b), 4) * 24}px` }}
            >
              <span className="hop-target flex shrink-0 items-end">
                <Avatar name={head ?? root?.name ?? "?"} photoUrl={graph.people.get(headPerson ?? "")?.photoUrl} size={68} />
                {second && (
                  <span className="-ml-5 rounded-full ring-4 ring-white">
                    <Avatar name={second} size={42} />
                  </span>
                )}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl leading-tight">{root?.name ?? "Unknown"} branch</h2>
                  <div className="flex flex-wrap gap-2 text-xs">
                    {mine && <span className="chip bg-accent-soft text-accent-strong">You lead this</span>}
                    {n > 0 && <span className="chip bg-[#ffe9a8] text-[#5c4300]">{n} waiting for approval</span>}
                    {open.some((o) => o.branchId === b.id) && (
                      <span className="chip bg-[#d5efff] text-[#0d4a70]">Change of head under way</span>
                    )}
                  </div>
                </div>
                <p className="text-sm text-muted">
                  {b.members.size} {b.members.size === 1 ? "person" : "people"} · Head: {head ?? "nobody yet"}
                  {second && ` · Second: ${second}`}
                </p>
              </span>
            </Link>
          );
        })}
      </section>

      {canCreate && data && (
        <section className="card mt-8 p-6">
          <h2 className="mb-3 font-display text-[22px] leading-tight">Create a branch</h2>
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
    <main>
      <PageHero title="Family heads" field="sun" birds={["Old captain owl", "Second in command", "Deputy"]} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-10 md:px-8">
        <Suspense fallback={<HoppingBird />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}
