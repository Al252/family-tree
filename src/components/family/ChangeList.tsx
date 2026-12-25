import Link from "next/link";
import { decide, withdraw } from "@/app/actions/family";
import type { ChangeRequest } from "@/db/schema";
import { Avatar } from "@/components/Avatar";
import { RunButton } from "./RunButton";

const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** Pending edits, with approve / decline for those who can decide and withdraw for whoever asked. */
export function ChangeList({
  items,
  canDecide,
  meId,
  empty,
}: {
  items: { cr: ChangeRequest; requester: string }[];
  canDecide: boolean;
  meId: string;
  empty?: string;
}) {
  if (!items.length) return empty ? <p className="text-sm text-muted">{empty}</p> : null;
  return (
    <ul className="flex flex-col divide-y divide-line">
      {items.map(({ cr, requester }) => (
        <li key={cr.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3 text-sm">
            <Avatar name={requester} size={44} />
            <div className="min-w-0">
              <p>
                <span className="font-semibold">{cr.requestedBy === meId ? "You" : requester}</span> asked to {cr.summary}.
              </p>
              <p className="text-xs text-muted">
                {fmt(cr.createdAt)}
                {cr.personId && (
                  <>
                    {" · "}
                    <Link className="link" href={`/people/${cr.personId}`}>
                      View person
                    </Link>
                  </>
                )}
              </p>
              {cr.kind === "updateAbout" && (cr.payload as { about?: string }).about && (
                <blockquote className="mt-2 max-h-60 overflow-y-auto border-l-2 border-line-strong pl-3 break-words whitespace-pre-line text-ink-2">
                  {(cr.payload as { about: string }).about}
                </blockquote>
              )}
            </div>
          </div>
          <div className="flex shrink-0 gap-2">
            {canDecide && (
              <>
                <RunButton
                  action={decide.bind(null, cr.id, true)}
                  label="Approve"
                  pendingLabel="Approving…"
                  className="btn-primary h-10 px-4"
                />
                <RunButton
                  action={decide.bind(null, cr.id, false)}
                  label="Decline"
                  pendingLabel="Declining…"
                  className="btn-secondary h-10 px-4"
                />
              </>
            )}
            {!canDecide && cr.requestedBy === meId && (
              <RunButton action={withdraw.bind(null, cr.id)} label="Withdraw" className="btn-secondary h-10 px-4" />
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}
