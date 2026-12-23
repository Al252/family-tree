import { Suspense } from "react";
import { HoppingBird, PageHero } from "@/components/PageHero";
import { notFound } from "next/navigation";
import { MatchActions, ReplyForm } from "@/components/privacy/AnswerForms";
import type { PrivacyRequest } from "@/db/schema";
import { requirePageAccount } from "@/server/auth";
import { emailEnabled } from "@/server/email";
import { siteOperatorId } from "@/server/members";
import { dueDate, findMatches, listRequests } from "@/server/privacy-requests";

export const metadata = { title: "Privacy requests" };

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const KIND: Record<string, string> = {
  remove: "Remove",
  correct: "Correct details of",
  copy: "Send a copy about",
  other: "Question about",
};
const ABOUT: Record<string, string> = {
  self: "themselves",
  child: "their child",
  other: "someone else, with permission",
  died: "someone who has died",
};

async function OpenRequest({ r }: { r: PrivacyRequest }) {
  const matches = await findMatches(r);
  return (
    <li className="card flex flex-col gap-5 p-6">
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-display text-[22px] leading-tight">
            {KIND[r.kind]} {r.personName}
          </h2>
          <span className="text-sm text-muted">Answer by {fmt(dueDate(r))}</span>
        </div>
        <p className="mt-1 text-sm text-muted">
          From {r.requesterName} ({r.requesterEmail}
          {!r.confirmedAt && ", address not confirmed"}), about {ABOUT[r.about]}
          {r.familyName && `. Family: ${r.familyName}`}
        </p>
        {r.details && <p className="mt-3 text-sm whitespace-pre-line text-ink-2">“{r.details}”</p>}
      </div>
      <div>
        <h3 className="text-sm font-semibold">Possible matches</h3>
        {matches.length === 0 ? (
          <p className="mt-1 text-sm text-muted">Nobody with a similar name is on any tree now.</p>
        ) : (
          <>
            <p className="mt-1 text-xs text-muted">Check that it’s the same person. Many people share a name.</p>
            <ul className="mt-2 divide-y divide-line">
              {matches.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p>
                      <span className="font-semibold">{m.name}</span>{" "}
                      <span className="text-muted">
                        · {m.tree}
                        {m.origin && `, ${m.origin}`}
                      </span>
                    </p>
                    <p className="text-xs text-muted">
                      {[
                        m.isLiving ? "Living" : "Deceased",
                        m.born && `born ${m.born}`,
                        m.parents.length > 0 && `child of ${m.parents.join(" and ")}`,
                        m.partners.length > 0 && `partner of ${m.partners.join(", ")}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <MatchActions requestId={r.id} personId={m.id} asked={m.asked} canRemove={r.kind === "remove"} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <ReplyForm requestId={r.id} emails={emailEnabled()} />
    </li>
  );
}

async function Content() {
  const me = await requirePageAccount();
  if ((await siteOperatorId()) !== me.id) notFound();
  const { open, closed } = await listRequests();
  return (
    <div className="mt-6 flex flex-col gap-6">
      {open.length === 0 ? (
        <p className="card p-6 text-sm text-muted">Nothing waiting for you.</p>
      ) : (
        <ul className="flex flex-col gap-6">
          {open.map((r) => (
            <OpenRequest key={r.id} r={r} />
          ))}
        </ul>
      )}
      {closed.length > 0 && (
        <section className="card p-6">
          <h2 className="font-display text-[22px] leading-tight">Answered</h2>
          <ul className="mt-2 divide-y divide-line text-sm">
            {closed.map((r) => (
              <li key={r.id} className="py-3">
                <p>
                  {KIND[r.kind]} {r.personName}{" "}
                  <span className="text-muted">
                    · {r.requesterName} · {fmt(r.closedAt!)}
                  </span>
                </p>
                <p className="mt-1 text-xs whitespace-pre-line text-muted">{r.reply}</p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function RequestsPage() {
  return (
    <main>
      <PageHero title="Privacy requests" field="sky" birds={["Quiet reader", "Careful keeper", "Listener"]}>
        <p>From the public removal page. They can concern any family on this site.</p>
      </PageHero>
      <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-10 md:px-8">
        <Suspense fallback={<HoppingBird />}>
          <Content />
        </Suspense>
      </div>
    </main>
  );
}
