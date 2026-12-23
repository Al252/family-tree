import { Suspense } from "react";
import { sql } from "drizzle-orm";
import { cancelJoinRequest, deleteEmptyFamily, switchFamily } from "@/app/actions/join";
import { JoinRequestForm, StartFamilyForm } from "@/components/family/JoinForms";
import { UnclaimedTree } from "@/components/family/UnclaimedTree";
import { ConfirmButton } from "@/components/people/ConfirmButton";
import { RunButton } from "@/components/family/RunButton";
import { db, schema } from "@/db";
import { ConfirmEmailPanel } from "@/components/account/EmailForms";
import { ROLE_LABELS, mustConfirmEmail, requirePageAccount } from "@/server/auth";
import { familyHeads, loadBranchesFresh } from "@/server/governance";
import { familyAccounts, myFamilies, orphanedTrees } from "@/server/members";

export const metadata = { title: "Your family" };

const { trees } = schema;

async function Content({ searchParams }: { searchParams: PageProps<"/join">["searchParams"] }) {
  const me = await requirePageAccount();
  const sp = await searchParams;
  const mustConfirm = mustConfirmEmail(me);
  const ownSurname = me.name.trim().split(/\s+/).at(-1) ?? "";
  const q = (typeof sp.surname === "string" ? sp.surname : ownSurname).trim();

  const mine = await myFamilies(me.id);
  const activeIds = new Set(mine.filter((m) => m.status === "active").map((m) => m.tree.id));
  const pendingIds = new Set(mine.filter((m) => m.status === "pending").map((m) => m.tree.id));

  // A tree nobody belongs to (the pre-accounts tree) can't take join requests: it is claimed with the family password instead.
  const orphans = await orphanedTrees();
  const orphanIds = new Set(orphans.map((t) => t.id));
  // Outsiders see only a family's name, surname, origin and heads; never its tree.
  const matches = q && !mustConfirm
    ? (await db.select().from(trees).where(sql`lower(${trees.surname}) = lower(${q})`).limit(20)).filter((t) => !activeIds.has(t.id) && !orphanIds.has(t.id))
    : [];
  const cards = await Promise.all(
    matches.map(async (t) => {
      const [heads, { list }, accounts] = await Promise.all([familyHeads(t.id), loadBranchesFresh(t.id), familyAccounts(t.id)]);
      const name = (id: string | null) => accounts.find((a) => a.id === id)?.name;
      const branches = list
        .filter((b) => b.headUserId)
        .map((b) => ({ id: b.id, label: `Branch led by ${[name(b.headUserId), name(b.secondUserId)].filter(Boolean).join(" and ")}` }));
      return { t, heads, branches, members: accounts.length };
    }),
  );

  return (
    <div className="mt-6 flex flex-col gap-6">
      {mine.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-3 text-lg font-semibold">Your families</h2>
          <ul className="flex flex-col divide-y divide-line">
            {mine.map(({ tree, status, role, people, canDelete }) => (
              <li key={tree.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold">{tree.name}</span>
                  {tree.origin && <span className="text-muted"> · {tree.origin}</span>}
                  {me.treeId === tree.id && <span className="text-muted"> · you’re here now</span>}
                  <span className="block text-xs text-muted">
                    {people === null ? "" : people === 0 ? "Empty · " : `${people} ${people === 1 ? "person" : "people"} · `}
                    {status === "active" && `${ROLE_LABELS[role]} · `}started {tree.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                  </span>
                </span>
                {status === "pending" ? (
                  <span className="flex items-center gap-3">
                    <span className="text-xs text-muted">Waiting for approval</span>
                    <RunButton action={cancelJoinRequest.bind(null, tree.id)} label="Cancel" className="text-xs text-muted hover:text-danger hover:underline" />
                  </span>
                ) : (
                  <span className="flex flex-wrap items-center justify-end gap-3">
                    {canDelete && (
                      <ConfirmButton
                        action={deleteEmptyFamily.bind(null, tree.id)}
                        label="Delete"
                        className="text-xs text-muted hover:text-danger hover:underline"
                        prompt="Delete this empty family?"
                        confirmLabel="Delete it"
                      />
                    )}
                    {me.treeId !== tree.id && <RunButton action={switchFamily.bind(null, tree.id)} label="Open" className="btn-secondary h-9 px-3 text-sm" />}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <UnclaimedTree />

      {mustConfirm ? (
        <ConfirmEmailPanel email={me.email} />
      ) : (
        <>
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Find your family</h2>
            <form className="mt-3 flex gap-2" role="search">
              <label htmlFor="surname" className="sr-only">
                Surname
              </label>
              <input id="surname" name="surname" defaultValue={q} placeholder="Surname" className="field" />
              <button className="btn-secondary">Search</button>
            </form>
            {q && cards.length === 0 && <p className="mt-4 text-sm text-muted">No other families with the surname “{q}” yet.</p>}
            <ul className="mt-4 flex flex-col gap-4">
              {cards.map(({ t, heads, branches, members }) => (
                <li key={t.id} className="rounded-xl border border-line p-4">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-semibold">{t.name}</h3>
                    <span className="text-xs text-muted">
                      {members} {members === 1 ? "member" : "members"}
                    </span>
                  </div>
                  <p className="text-sm text-muted">{t.origin ? `From ${t.origin}` : "Place of origin not given"}</p>
                  <p className="mt-1 text-sm">
                    <span className="text-muted">Family heads: </span>
                    {heads.map((h) => h.name).join(", ") || "none yet"}
                  </p>
                  {pendingIds.has(t.id) ? (
                    <p role="status" className="mt-3 text-sm text-accent">
                      Request sent. You’ll be able to see the tree once a family head approves it.
                    </p>
                  ) : (
                    <details className="mt-3">
                      <summary className="link cursor-pointer text-sm">This is my family</summary>
                      <div className="mt-3">
                        <JoinRequestForm treeId={t.id} branches={branches} />
                      </div>
                    </details>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <section className="card p-6">
            <h2 className="text-lg font-semibold">A different family?</h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              Start your own family tree. You’ll be its owner and family head, and it stays private: other people only see its name, place of
              origin and heads.
            </p>
            <StartFamilyForm surname={q || ownSurname} />
          </section>
        </>
      )}
    </div>
  );
}

export default function JoinPage(props: PageProps<"/join">) {
  return (
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Your family</h1>
      <p className="mt-1 text-sm text-muted">Join your family’s tree, or start a new one.</p>
      <Suspense fallback={<p className="mt-6 text-muted">Loading…</p>}>
        <Content searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
