import { Suspense } from "react";
import { EmptyNest, HoppingBird, PageHero } from "@/components/PageHero";
import { readAll } from "@/app/actions/family";
import { Avatar } from "@/components/Avatar";
import { ChangeList } from "@/components/family/ChangeList";
import { and, eq } from "drizzle-orm";
import { JoinRequestDecision } from "@/components/family/JoinRequestDecision";
import { db, schema } from "@/db";
import { requirePageAccount } from "@/server/auth";
import { joinApprovers, listNotifications, myRequests, requestsAwaiting } from "@/server/governance";
import { familyAccounts } from "@/server/members";
import { settleDueSuccessions } from "@/server/succession";
import { loadGraph } from "@/server/tree";

export const metadata = { title: "Inbox" };

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const STATUS: Record<string, string> = {
  pending: "Waiting",
  applied: "Approved",
  rejected: "Declined",
  failed: "Approved, but failed",
  withdrawn: "Withdrawn",
};

async function JoinRequests({ treeId, meId, isOwner }: { treeId: string; meId: string; isOwner: boolean }) {
  const pending = await db
    .select({
      userId: schema.treeMembers.userId,
      message: schema.treeMembers.message,
      branchId: schema.treeMembers.requestedBranchId,
      name: schema.users.name,
      email: schema.users.email,
      at: schema.treeMembers.createdAt,
    })
    .from(schema.treeMembers)
    .innerJoin(schema.users, eq(schema.users.id, schema.treeMembers.userId))
    .where(and(eq(schema.treeMembers.treeId, treeId), eq(schema.treeMembers.status, "pending")));
  const mineToDecide = [];
  for (const r of pending) if (isOwner || (await joinApprovers(treeId, r.branchId)).includes(meId)) mineToDecide.push(r);
  if (!mineToDecide.length) return null;
  const [data, accounts] = await Promise.all([loadGraph(treeId), familyAccounts(treeId)]);
  const taken = new Set(accounts.map((a) => a.personId));
  const people = data.people
    .filter((p) => !taken.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({ id: p.id, name: p.name, label: p.label }));
  return (
    <section className="card p-6">
      <h2 className="mb-2 font-display text-[22px] leading-tight">Asking to join the family</h2>
      <ul className="flex flex-col divide-y divide-line">
        {mineToDecide.map((r) => (
          <li key={r.userId} className="flex flex-col gap-3 py-3 text-sm">
            <div className="flex items-center gap-3">
              <Avatar name={r.name} size={48} />
              <div>
                <p>
                  <span className="font-semibold">{r.name}</span> <span className="text-muted">({r.email})</span> · {fmt(r.at)}
                </p>
                {r.message && <p className="mt-1 text-ink-2">“{r.message}”</p>}
              </div>
            </div>
            <JoinRequestDecision userId={r.userId} people={people} />
          </li>
        ))}
      </ul>
    </section>
  );
}

async function Content() {
  const me = await requirePageAccount();
  if (me.treeId) await settleDueSuccessions(me.treeId);
  const [awaiting, notes, mine] = await Promise.all([
    me.treeId ? requestsAwaiting(me, me.treeId) : Promise.resolve([]),
    listNotifications(me.id),
    myRequests(me.id),
  ]);
  const unread = notes.filter((n) => !n.readAt).length;

  return (
    <div className="mt-6 flex flex-col gap-6">
      {me.treeId && <JoinRequests treeId={me.treeId} meId={me.id} isOwner={me.role === "owner"} />}
      {awaiting.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-2 font-display text-[22px] leading-tight">Waiting for your approval</h2>
          <ChangeList items={awaiting} canDecide meId={me.id} />
        </section>
      )}

      <section className="card p-6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="font-display text-[22px] leading-tight">Notifications</h2>
          {unread > 0 && (
            <form action={readAll}>
              <button className="link text-sm">Mark all as read</button>
            </form>
          )}
        </div>
        {notes.length === 0 ? (
          <EmptyNest bird="Napping post bird" title="No post today">
            Approvals, votes and family news will land here.
          </EmptyNest>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {notes.map((n) => (
              <li key={n.id} className="flex items-start gap-3 py-3 text-sm">
                <span
                  className={`mt-1 h-3.5 w-3.5 shrink-0 rounded-full ${n.readAt ? "bg-line" : "bg-coral ring-4 ring-coral/25"}`}
                  aria-label={n.readAt ? undefined : "Unread"}
                />
                <div className={`min-w-0 flex-1 ${n.readAt ? "" : "font-bold"}`}>
                  {n.href ? (
                    // Not a Link: this marks the notice read and may switch family, so it must never be prefetched.
                    <a href={`/notice/${n.id}`} className="hover:underline">
                      {n.text}
                    </a>
                  ) : (
                    n.text
                  )}
                  <p className="text-xs text-muted">{fmt(n.createdAt)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {mine.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-2 font-display text-[22px] leading-tight">Your requests</h2>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {mine.map((cr) => (
              <li key={cr.id} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  {cr.summary.charAt(0).toUpperCase() + cr.summary.slice(1)}
                  {cr.error && <span className="block text-xs text-danger">{cr.error}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">
                  {STATUS[cr.status]} · {fmt(cr.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function InboxPage() {
  return (
    <main>
      <PageHero title="Fresh from the post bird" field="pink" birds={["Post bird", "Letter dove", "Stamp"]} />
      <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-10 md:px-8">
        <Suspense fallback={<HoppingBird />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}
