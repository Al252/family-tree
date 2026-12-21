import Link from "next/link";
import { Suspense } from "react";
import { readAll } from "@/app/actions/family";
import { ChangeList } from "@/components/family/ChangeList";
import { requirePageUser } from "@/server/auth";
import { listNotifications, myRequests, requestsAwaiting } from "@/server/governance";
import { settleDueSuccessions } from "@/server/succession";
import { getTree } from "@/server/tree";

export const metadata = { title: "Inbox" };

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const STATUS: Record<string, string> = { pending: "Waiting", applied: "Approved", rejected: "Declined", failed: "Approved, but failed", withdrawn: "Withdrawn" };

async function Content() {
  const me = await requirePageUser();
  const tree = await getTree();
  await settleDueSuccessions(tree.id);
  const [awaiting, notes, mine] = await Promise.all([requestsAwaiting(me, tree.id), listNotifications(me.id), myRequests(me.id)]);
  const unread = notes.filter((n) => !n.readAt).length;

  return (
    <div className="mt-6 flex flex-col gap-6">
      {awaiting.length > 0 && (
        <section className="card p-6">
          <h2 className="mb-2 text-lg font-semibold">Waiting for your approval</h2>
          <ChangeList items={awaiting} canDecide meId={me.id} />
        </section>
      )}

      <section className="card p-6">
        <div className="mb-2 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Notifications</h2>
          {unread > 0 && (
            <form action={readAll}>
              <button className="link text-sm">Mark all as read</button>
            </form>
          )}
        </div>
        {notes.length === 0 ? (
          <p className="text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {notes.map((n) => (
              <li key={n.id} className="flex items-start gap-3 py-3 text-sm">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-accent"}`} aria-label={n.readAt ? undefined : "Unread"} />
                <div className="min-w-0 flex-1">
                  {n.href ? (
                    <Link href={n.href} className="hover:underline">
                      {n.text}
                    </Link>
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
          <h2 className="mb-2 text-lg font-semibold">Your requests</h2>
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
    <main className="mx-auto w-full max-w-3xl p-4 md:p-8">
      <h1 className="font-display text-2xl font-semibold md:text-[28px]">Inbox</h1>
      <Suspense fallback={<p className="mt-6 text-muted">Loading…</p>}>
        <Content />
      </Suspense>
    </main>
  );
}
