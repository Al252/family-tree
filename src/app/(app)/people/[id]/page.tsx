/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import {
  deleteMedia,
  deletePerson,
  removeParentLink,
  removePartnerLink,
  setProfilePhoto,
  uploadPhotos,
} from "@/app/actions/people";
import { Avatar } from "@/components/Avatar";
import { ConfirmButton } from "@/components/people/ConfirmButton";
import { PhotoUpload } from "@/components/people/PhotoUpload";
import { inferLiving } from "@/lib/dates";
import { FamilyGraph } from "@/lib/tree-layout";
import { inArray } from "drizzle-orm";
import { linkMe } from "@/app/actions/family";
import { ChangeList } from "@/components/family/ChangeList";
import { RunButton } from "@/components/family/RunButton";
import { db, schema } from "@/db";
import { branchesContaining } from "@/lib/branches";
import { hasRole, requirePageUser } from "@/server/auth";
import { familyAccounts } from "@/server/members";
import { canApproveIn, canEditDirectly, governingBranch, isFamilyHead, loadBranches, pendingForPerson } from "@/server/governance";
import { FamilyForm } from "@/components/family/FamilyForm";
import { settleDueSuccessions } from "@/server/succession";
import { BranchPanel } from "@/components/family/BranchPanel";
import { displayName, getPersonDetail, getTree, loadGraph, mediaUrl } from "@/server/tree";

const EVENT_LABELS: Record<string, string> = {
  birth: "Born",
  death: "Died",
  burial: "Buried",
  christening: "Christened",
  baptism: "Baptised",
  residence: "Lived",
  occupation: "Occupation",
  education: "Education",
  emigration: "Emigrated",
  immigration: "Immigrated",
  marriage: "Married",
  divorce: "Divorced",
};

async function ProfileContent({
  params,
  searchParams,
}: {
  params: PageProps<"/people/[id]">["params"];
  searchParams: PageProps<"/people/[id]">["searchParams"];
}) {
  const { id } = await params;
  const sp = await searchParams;
  const detail = await getPersonDetail(id);
  if (!detail) notFound();
  const { person, events, photos } = detail;
  const me = await requirePageUser();
  const canEdit = hasRole(me, "editor");
  const tree = await getTree();
  await settleDueSuccessions(tree.id);
  const data = await loadGraph(tree.id);
  const { list: branchList } = await loadBranches(tree.id);
  const governing = await governingBranch(tree.id, id);
  const direct = await canEditDirectly(me, tree.id, id, { selfEdit: true });
  const canDecideHere = governing ? await canApproveIn(me, tree.id, governing.id) : false;
  const pending = await pendingForPerson(id);
  const visiblePending = canDecideHere ? pending : pending.filter((r) => r.cr.requestedBy === me.id);
  const linkedAccount = (await familyAccounts(tree.id)).find((a) => a.personId === id);
  const leaderIds = governing ? [governing.headUserId, governing.secondUserId].filter((x): x is string => !!x) : [];
  const leaderNames = leaderIds.length
    ? (await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, leaderIds))).map((u) => u.name)
    : [];
  const innermost = branchesContaining(branchList, id)[0];
  // A family head looking at their own profile can set the family's details here too.
  const ownHeadProfile = me.personId === id && (await isFamilyHead(me, tree.id));
  // Branches this person leads: their options live here, so a family head has one standard profile wherever it is opened from.
  const ledBranches = linkedAccount ? branchList.filter((b) => b.headUserId === linkedAccount.id || b.secondUserId === linkedAccount.id) : [];
  const graph = new FamilyGraph(data.people, data.families);
  const byId = new Map(data.people.map((p) => [p.id, p]));
  const name = displayName(person);
  const living = inferLiving(person.isLiving, events.some((e) => e.type === "death"), events.find((e) => e.type === "birth")?.dateText);
  const photoUrl = person.profileMediaId ? mediaUrl(person.profileMediaId) : null;

  const parentFams = graph.parentFamilies(id);
  const partnerFams = graph.partnerFamilies(id);
  const otherNames = [
    person.birthSurname && `Born ${person.givenName} ${person.birthSurname}`.trim(),
    person.nickname && `Known as “${person.nickname}”`,
  ].filter(Boolean);

  const PersonLink = ({ pid }: { pid: string }) => {
    const p = byId.get(pid);
    if (!p) return null;
    return (
      <Link href={`/people/${pid}`} className="flex items-center gap-3 rounded-xl p-2 hover:bg-ground">
        <Avatar name={p.name} photoUrl={p.photoUrl} tone={p.isLiving ? "green" : "warm"} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{p.name}</span>
          {p.label && <span className="block text-xs text-muted">{p.label}</span>}
        </span>
      </Link>
    );
  };

  return (
    <div className="flex flex-col gap-6">
      <Link href={`/tree?focus=${id}`} className="link text-sm">
        ← Show in tree
      </Link>
      {sp.pending === "1" && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Sent for approval{leaderNames.length ? ` to ${leaderNames.join(" and ")}` : ""}. It will show here once it’s approved.
        </p>
      )}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Avatar name={name} photoUrl={photoUrl} size={88} tone="solid" />
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-3xl font-semibold break-words">{name}</h1>
          {otherNames.length > 0 && <p className="mt-1 text-sm text-muted">{otherNames.join(" · ")}</p>}
          <p className="mt-1 text-sm text-muted">
            {living ? "Living" : "Deceased"}
            {linkedAccount && <> · {linkedAccount.id === me.id ? "This is you" : `${linkedAccount.name}’s account`}</>}
            {innermost && (
              <>
                {" · "}
                <Link className="link" href={`/family/${innermost.id}`}>
                  {byId.get(innermost.rootPersonId)?.name ?? "A"} branch
                </Link>
              </>
            )}
          </p>
          {canEdit && !direct && leaderNames.length > 0 && (
            <p className="mt-1 text-xs text-muted">Your changes to this person are sent to {leaderNames.join(" or ")} for approval.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {canEdit && (
            <Link href={`/people/${id}/edit`} className="btn-primary">
              Edit
            </Link>
          )}
          <Link href={`/tree?focus=${id}`} className="btn-secondary">
            Tree
          </Link>
          {!me.personId && !linkedAccount && <RunButton action={linkMe.bind(null, id)} label="This is me" className="btn-outline" />}
        </div>
      </header>


      {visiblePending.length > 0 && (
        <section className="card p-5 md:p-6">
          <h2 className="text-lg font-semibold">Waiting for approval</h2>
          <ChangeList items={visiblePending} canDecide={canDecideHere} meId={me.id} />
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex flex-col gap-6">
          <section className="card p-5 md:p-6" aria-labelledby="facts-h">
            <h2 id="facts-h" className="text-lg font-semibold">
              Life events
            </h2>
            {events.length ? (
              <ol className="mt-4 flex flex-col gap-3">
                {events.map((e) => (
                  <li key={e.id} className="flex gap-4 text-sm">
                    <span className="w-28 shrink-0 text-muted">{EVENT_LABELS[e.type] ?? e.type}</span>
                    <span>
                      {[e.dateText, e.place].filter(Boolean).join(" · ") || "Date unknown"}
                      {e.description && <span className="block text-muted">{e.description}</span>}
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-sm text-muted">
                No dates or places yet.{" "}
                {canEdit && (
                  <>
                    <Link className="link" href={`/people/${id}/edit`}>Add them</Link>.
                  </>
                )}
              </p>
            )}
            {person.notes && (
              <div className="mt-5 border-t border-line pt-4">
                <h3 className="text-sm font-semibold">Notes</h3>
                <p className="mt-2 text-sm whitespace-pre-line text-ink-2">{person.notes}</p>
              </div>
            )}
          </section>

          <section className="card p-5 md:p-6" aria-labelledby="photos-h">
            <h2 id="photos-h" className="text-lg font-semibold">
              Photos and documents
            </h2>
            {photos.length > 0 && (
              <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {photos.map((m) => (
                  <li key={m.id} className="flex flex-col gap-2">
                    <a href={mediaUrl(m.id, "full")} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-xl bg-ground">
                      {m.mimeType.startsWith("image/") ? (
                        <img src={mediaUrl(m.id)} alt={m.caption ?? `Photo of ${name}`} className="aspect-square w-full object-cover" />
                      ) : (
                        <span className="flex aspect-square items-center justify-center p-3 text-center text-sm text-ink-2">{m.fileName ?? "Document"}</span>
                      )}
                    </a>
                    {m.caption && <p className="text-xs text-ink-2">{m.caption}</p>}
                    {canEdit && <div className="flex flex-wrap gap-2 text-xs">
                      {m.mimeType.startsWith("image/") && person.profileMediaId !== m.id && (
                        <form action={setProfilePhoto.bind(null, id, m.id)}>
                          <button className="link">Use as profile photo</button>
                        </form>
                      )}
                      {person.profileMediaId === m.id && <span className="text-muted">Profile photo</span>}
                      <ConfirmButton action={deleteMedia.bind(null, m.id)} label="Delete" className="text-danger hover:underline" prompt="Delete?" confirmLabel="Delete" />
                    </div>}
                  </li>
                ))}
              </ul>
            )}
            {canEdit ? (
              <div className="mt-4">
                <PhotoUpload action={uploadPhotos.bind(null, id)} />
              </div>
            ) : (
              !photos.length && <p className="mt-3 text-sm text-muted">No photos yet.</p>
            )}
          </section>
        </div>

        <aside className="flex flex-col gap-6">
          <section className="card p-5" aria-labelledby="family-h">
            <h2 id="family-h" className="text-lg font-semibold">
              Family
            </h2>

            <h3 className="mt-4 text-xs font-semibold tracking-wide text-muted uppercase">Parents</h3>
            {parentFams.length ? (
              parentFams.map((f) => (
                <div key={f.id} className="mt-1">
                  {[f.partner1Id, f.partner2Id].filter((p): p is string => !!p).map((p) => (
                    <PersonLink key={p} pid={p} />
                  ))}
                  {!f.partner1Id && !f.partner2Id && <p className="p-2 text-sm text-muted">Parents unknown</p>}
                  {canEdit && <div className="px-2">
                    <ConfirmButton
                      action={removeParentLink.bind(null, f.id, id)}
                      label="Unlink from these parents"
                      className="text-xs text-muted hover:text-danger hover:underline"
                      prompt="Unlink?"
                      confirmLabel="Unlink"
                    />
                  </div>}
                </div>
              ))
            ) : (
              <p className="p-2 text-sm text-muted">None added</p>
            )}
            {canEdit && parentFams.every((f) => !f.partner1Id || !f.partner2Id) && (
              <Link href={`/people/new?relation=parent&of=${id}`} className="link mt-1 block px-2 text-sm">
                + Add parent
              </Link>
            )}

            <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Partners and children</h3>
            {partnerFams.map((f) => {
              const other = f.partner1Id === id ? f.partner2Id : f.partner1Id;
              return (
                <div key={f.id} className="mt-2 rounded-xl border border-line p-2">
                  {other ? <PersonLink pid={other} /> : <p className="p-2 text-sm text-muted">Partner unknown</p>}
                  {f.childIds.length > 0 && (
                    <div className="ml-4 border-l border-line pl-2">
                      {f.childIds.map((c) => (
                        <PersonLink key={c} pid={c} />
                      ))}
                    </div>
                  )}
                  {canEdit && <div className="flex flex-wrap gap-3 px-2 pt-1 text-xs">
                    <Link className="link" href={`/people/new?relation=child&of=${id}`}>
                      + Add child
                    </Link>
                    {other && (
                      <ConfirmButton
                        action={removePartnerLink.bind(null, f.id, other)}
                        label="Unlink partner"
                        className="text-muted hover:text-danger hover:underline"
                        prompt="Unlink?"
                        confirmLabel="Unlink"
                      />
                    )}
                  </div>}
                </div>
              );
            })}
            {canEdit && <div className="mt-2 flex flex-wrap gap-4 px-2 text-sm">
              <Link href={`/people/new?relation=partner&of=${id}`} className="link">
                + Add partner
              </Link>
              {partnerFams.length === 0 && (
                <Link href={`/people/new?relation=child&of=${id}`} className="link">
                  + Add child
                </Link>
              )}
            </div>}

            <h3 className="mt-5 text-xs font-semibold tracking-wide text-muted uppercase">Siblings</h3>
            {graph.siblings(id).map((s) => (
              <PersonLink key={s} pid={s} />
            ))}
            {canEdit && (
              <Link href={`/people/new?relation=sibling&of=${id}`} className="link mt-1 block px-2 text-sm">
                + Add sibling
              </Link>
            )}
          </section>

          {canEdit && <section className="card p-5">
            <h2 className="text-sm font-semibold">Delete {name}</h2>
            <p className="mt-1 text-sm text-muted">Removes this person, their events and links. Their relatives stay in the tree.</p>
            <div className="mt-3">
              <ConfirmButton action={deletePerson.bind(null, id)} label="Delete person" prompt="Delete for good?" confirmLabel="Delete" />
            </div>
          </section>}
        </aside>
      </div>

      {ownHeadProfile && (
        <section className="card p-5 md:p-6" aria-labelledby="family-details-h">
          <h2 id="family-details-h" className="text-lg font-semibold">
            Your family
          </h2>
          <p className="mt-1 mb-4 text-sm text-muted">
            As a family head, you set how your family appears to people searching for their surname. They see only this, never the tree.
          </p>
          <FamilyForm name={tree.name} surname={tree.surname ?? ""} origin={tree.origin ?? ""} canEdit />
        </section>
      )}

      {ledBranches.length > 0 && (
        <section className="card flex flex-col gap-8 p-5 md:p-6" aria-label="Family head">
          {ledBranches.map((b) => (
            <BranchPanel key={b.id} branchId={b.id} onProfile />
          ))}
        </section>
      )}
    </div>
  );
}

export default function PersonPage(props: PageProps<"/people/[id]">) {
  return (
    <main className="mx-auto w-full max-w-6xl p-4 md:p-8">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <ProfileContent params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
