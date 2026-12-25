import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { answerHeadClaim, answerSuccession, callVote, cancelChangeOfHead, claimHead, deleteBranch, revokeChangeOfHead, setLeader, stepDown, vote } from "@/app/actions/family";
import { ConfirmButton } from "@/components/people/ConfirmButton";
import { ChangeList } from "@/components/family/ChangeList";
import { LeaderSelect } from "@/components/family/LeaderSelect";
import { RunButton } from "@/components/family/RunButton";
import { db, schema } from "@/db";
import { successionMode, tallyVotes } from "@/lib/branches";
import { requirePageUser } from "@/server/auth";
import { canApproveIn, eligibleMembers, leadersOf, loadBranches } from "@/server/governance";
import { REVOKE_DAYS, WINDOW_DAYS, claimTally, openSuccession, revocableSuccession, settleDueSuccessions, successionPool } from "@/server/succession";
import { familyAccounts } from "@/server/members";
import { getTree } from "@/server/tree";


const fmt = (d: Date | null) => (d ? d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");

/**
 * Everything about one branch: leaders, edits waiting for approval, change of head and its people.
 * Shown on the head's own profile (one standard profile wherever it is opened from), and on its own page for a branch with no head yet.
 */
export async function BranchPanel({ branchId: id, onProfile = false }: { branchId: string; onProfile?: boolean }) {
  const me = await requirePageUser();
  const tree = await getTree();
  await settleDueSuccessions(tree.id);
  const { list, graph } = await loadBranches(tree.id);
  const b = list.find((x) => x.id === id);
  if (!b) notFound();

  const root = graph.people.get(b.rootPersonId);
  const accounts = await familyAccounts(tree.id);
  const userName = (uid: string | null) => accounts.find((a) => a.id === uid)?.name ?? "Unknown";
  const eligible = await eligibleMembers(tree.id, b);
  const pool = await successionPool(tree.id, b);
  const mode = successionMode(pool.length);
  const succession = await openSuccession(b.id);
  const revocable = await revocableSuccession(b.id);
  const canRevoke = !!revocable && (me.role === "owner" || [revocable.previousHeadUserId, revocable.previousSecondUserId].includes(me.id));
  const isHead = b.headUserId === me.id;
  const isSecond = b.secondUserId === me.id;
  const canDecide = await canApproveIn(me, tree.id, b.id);
  const canAppointHead = me.role === "owner" || (canDecide && !leadersOf(b).includes(me.id)) || isHead;
  const inPool = pool.some((u) => u.id === me.id);

  const requests = await db
    .select({ cr: schema.changeRequests, requester: schema.users.name })
    .from(schema.changeRequests)
    .innerJoin(schema.users, eq(schema.users.id, schema.changeRequests.requestedBy))
    .where(and(eq(schema.changeRequests.branchId, b.id), eq(schema.changeRequests.status, "pending")))
    .orderBy(desc(schema.changeRequests.createdAt));
  const visibleRequests = canDecide ? requests : requests.filter((r) => r.cr.requestedBy === me.id);

  const votes = succession?.status === "voting" ? await db.select().from(schema.successionVotes).where(eq(schema.successionVotes.successionId, succession.id)) : [];
  const myVote = votes.find((v) => v.voterUserId === me.id)?.candidateUserId;
  const { counts } = tallyVotes(votes);
  // Someone who put themselves forward: the branch's members approve or reject.
  const claim = succession?.kind === "claim" && succession.status === "awaiting_heads" ? await claimTally(tree.id, b, succession) : null;
  const canAnswerClaim = !!claim?.voters.some((v) => v.id === me.id);
  const myAnswer = claim?.votes.find((v) => v.voterUserId === me.id);
  const iApproved = myAnswer ? myAnswer.candidateUserId === succession?.candidateUserId : null;

  const history = await db
    .select()
    .from(schema.successions)
    .where(eq(schema.successions.branchId, b.id))
    .orderBy(desc(schema.successions.createdAt))
    .limit(5);

  const linkedPeople = [...b.members]
    .map((pid) => ({ pid, person: graph.people.get(pid), account: accounts.find((a) => a.personId === pid) }))
    .filter((x) => x.person)
    .sort((x, y) => (x.account ? 0 : 1) - (y.account ? 0 : 1) || x.person!.name.localeCompare(y.person!.name));

  return (
    <div id={`branch-${b.id}`} className="flex scroll-mt-20 flex-col gap-6">
      {!onProfile && (
        <Link href="/family" className="link text-sm">
          ← All branches
        </Link>
      )}
      <header>
        {onProfile ? (
          <h2 className="text-xl font-semibold tracking-tight md:text-2xl">
            {root?.name ?? "Unknown"} branch
            <span className="ml-2 align-middle rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent-strong">Family head options</span>
          </h2>
        ) : (
          <h1 className="text-2xl font-semibold tracking-tight md:text-[28px]">{root?.name ?? "Unknown"} branch</h1>
        )}
        <p className="mt-1 text-sm text-muted">
          {root?.name}, their partners and descendants: {b.members.size} {b.members.size === 1 ? "person" : "people"}.{" "}
          <Link className="link" href={`/tree?focus=${b.rootPersonId}&view=descendants`}>
            Show in tree
          </Link>
        </p>
      </header>

      <section className="card flex flex-col gap-4 p-6">
        <h2 className="title-2">Leaders</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="label">Family head</p>
            {canAppointHead ? (
              <LeaderSelect action={setLeader.bind(null, b.id, "head")} current={b.headUserId} options={eligible} label="Family head" allowNone={me.role === "owner"} />
            ) : (
              <p className="text-sm font-semibold">{b.headUserId ? userName(b.headUserId) : "Nobody yet"}</p>
            )}
          </div>
          <div>
            <p className="label">Second</p>
            {canAppointHead ? (
              <LeaderSelect
                action={setLeader.bind(null, b.id, "second")}
                current={b.secondUserId}
                options={eligible.filter((u) => u.id !== b.headUserId)}
                label="Second"
                allowNone
              />
            ) : (
              <p className="text-sm font-semibold">{b.secondUserId ? userName(b.secondUserId) : "Nobody"}</p>
            )}
            <p className="mt-1 text-xs text-muted">The head’s deputy: can approve edits too.</p>
          </div>
        </div>
        {eligible.length === 0 && (
          <p className="text-sm text-muted">Nobody in this branch has linked their account yet. Leaders must be editors linked to someone in the branch.</p>
        )}
        {(isHead || isSecond) && (
          <div>
            <ConfirmButton
              action={stepDown.bind(null, b.id)}
              label={isHead ? (b.secondUserId ? "Step down (your second takes over)" : "Step down") : "Step down as second"}
              className="btn-secondary"
              prompt="Step down?"
              confirmLabel="Step down"
            />
          </div>
        )}
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="title-2">Waiting for approval</h2>
        <ChangeList
          items={visibleRequests}
          canDecide={canDecide}
          meId={me.id}
          empty={canDecide ? "Nothing waiting." : "Edits by family members to people in this branch wait here for the head or second."}
        />
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="title-2">Change of head</h2>
        {revocable && (
          <div className="flex flex-col gap-3 note">
            <p>
              <span className="font-semibold">{userName(revocable.candidateUserId)}</span> took over on {fmt(revocable.resolvedAt)} because nobody
              answered within {WINDOW_DAYS} days. {revocable.previousHeadUserId ? userName(revocable.previousHeadUserId) : "The previous head"}
              {revocable.previousSecondUserId ? ` or ${userName(revocable.previousSecondUserId)}` : ""} can revoke it until {fmt(revocable.revocableUntil)}.
            </p>
            {canRevoke && (
              <div>
                <RunButton action={revokeChangeOfHead.bind(null, revocable.id)} label="Revoke and take back control" className="btn-primary" />
              </div>
            )}
          </div>
        )}
        {succession ? (
          <div className="flex flex-col gap-3 rounded-2xl border border-line p-4">
            {succession.status === "voting" ? (
              <>
                <p className="text-sm">
                  <span className="font-semibold">{userName(succession.startedBy)}</span> called a vote for a new head. Voting closes{" "}
                  {fmt(succession.votingEndsAt)}, or sooner once everyone has voted ({votes.length} of {pool.length} so far).
                </p>
                {inPool ? (
                  <ul className="flex flex-col gap-2">
                    {pool.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-3 text-sm">
                        <span>
                          {c.name}
                          {c.id === me.id && <span className="text-muted"> (you)</span>}
                          <span className="text-muted"> · {counts.get(c.id) ?? 0} votes</span>
                        </span>
                        {myVote === c.id ? (
                          <span className="text-xs font-semibold text-accent">Your vote</span>
                        ) : (
                          <RunButton action={vote.bind(null, succession.id, c.id)} label={myVote ? "Change vote" : "Vote"} className="btn-secondary h-10 px-4" />
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Everyone linked in this branch, apart from the head and second, can vote.</p>
                )}
                <p className="text-xs text-muted">
                  The winner is then put to the current head and second, who have {WINDOW_DAYS} days to accept or reject it. If neither answers,
                  the winner takes over, and they have {REVOKE_DAYS} more days to revoke it.
                </p>
              </>
            ) : (
              <>
                {claim ? (
                  <>
                    <p className="text-sm">
                      <span className="font-semibold">{userName(succession.candidateUserId)}</span> put themselves forward to become head.
                      Everyone else in this branch is asked to approve. A majority decides; if nobody answers by {fmt(succession.objectionEndsAt)},
                      it stands.
                      {leadersOf(b).length > 0 &&
                        ` The current head or second can also reject it until then, and if it goes through without them they have ${REVOKE_DAYS} more days to revoke it.`}
                    </p>
                    <p className="text-sm text-muted">
                      {claim.approvals} approved · {claim.rejections} rejected · {claim.voters.length - claim.votes.length} not answered yet
                    </p>
                    {canAnswerClaim && (
                      <div className="flex flex-wrap items-center gap-2">
                        {iApproved !== null && (
                          <span className="text-xs font-semibold text-accent">You {iApproved ? "approved" : "rejected"}</span>
                        )}
                        {iApproved !== true && (
                          <RunButton action={answerHeadClaim.bind(null, succession.id, true)} label="Approve" className="btn-primary" />
                        )}
                        {iApproved !== false && (
                          <RunButton action={answerHeadClaim.bind(null, succession.id, false)} label="Reject" className="btn-secondary" />
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-sm">
                    <span className="font-semibold">{userName(succession.candidateUserId)}</span> won the vote to become head. It takes effect on{" "}
                    {fmt(succession.objectionEndsAt)} unless the current head or second rejects it. After that, they have {REVOKE_DAYS} more days to
                    revoke it.
                  </p>
                )}
                {(leadersOf(b).includes(me.id) || (me.role === "owner" && !canAnswerClaim)) && (
                  <div className="flex flex-wrap gap-2">
                    <RunButton action={answerSuccession.bind(null, succession.id, true)} label="Accept now" className="btn-primary" />
                    <RunButton action={answerSuccession.bind(null, succession.id, false)} label="Reject" className="btn-secondary" />
                  </div>
                )}
              </>
            )}
            {(succession.startedBy === me.id || me.role === "owner") && (
              <div>
                <RunButton action={cancelChangeOfHead.bind(null, succession.id)} label="Cancel this" className="text-sm text-muted hover:text-danger hover:underline" />
              </div>
            )}
          </div>
        ) : (
          <>
            <p className="text-sm text-muted">
              If the head and second can’t be reached, the family can choose someone else. With only one other person able to lead, they can
              put themselves forward, and everyone else in the branch is asked to approve (a majority decides; if nobody answers in{" "}
              {WINDOW_DAYS} days, it stands). With more, anyone can call a vote. Either way the current head and second are told and have{" "}
              {WINDOW_DAYS} days to reject it, after which it takes effect. They then have {REVOKE_DAYS} more days to revoke it and take back
              control.
            </p>
            {inPool && mode === "claim" && (
              <div>
                <RunButton action={claimHead.bind(null, b.id)} label="Put myself forward as head" className="btn-primary" />
              </div>
            )}
            {inPool && mode === "election" && (
              <div>
                <RunButton action={callVote.bind(null, b.id)} label="Call a vote for a new head" className="btn-primary" />
              </div>
            )}
            {!inPool && !leadersOf(b).includes(me.id) && (
              <p className="text-xs text-muted">To take part, link your account to yourself on the tree (you must be in this branch and have editor access).</p>
            )}
          </>
        )}
        {history.filter((h) => h.outcome).length > 0 && (
          <ul className="mt-2 flex flex-col gap-1 border-t border-line pt-3 text-xs text-muted">
            {history
              .filter((h) => h.outcome)
              .map((h) => (
                <li key={h.id}>
                  {fmt(h.resolvedAt ?? h.createdAt)}: {h.kind === "claim" ? "Claim" : "Vote"}
                  {h.candidateUserId ? ` for ${userName(h.candidateUserId)}` : ""}, {h.status}. {h.outcome}
                </li>
              ))}
          </ul>
        )}
      </section>

      <section className="card p-6">
        <h2 className="title-2">People in this branch</h2>
        <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
          {linkedPeople.map(({ pid, person, account }) => (
            <li key={pid} className="flex items-center justify-between gap-2 border-b border-line py-2 text-sm">
              <Link href={`/people/${pid}`} className="link truncate">
                {person!.name}
              </Link>
              {account && <span className="shrink-0 text-xs text-muted">{account.name}’s account</span>}
            </li>
          ))}
        </ul>
      </section>

      {me.role === "owner" && (
        <section className="card p-5">
          <h2 className="text-sm font-semibold">Remove this branch</h2>
          <p className="mt-1 text-sm text-muted">People stay in the tree. Edits to them follow the next branch up, if any. Messages sent to this branch stay visible only to the people who wrote in them.</p>
          <div className="mt-3">
            <ConfirmButton action={deleteBranch.bind(null, b.id)} label="Remove branch" prompt="Remove it?" confirmLabel="Remove" />
          </div>
        </section>
      )}
    </div>
  );
}

