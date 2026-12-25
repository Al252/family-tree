import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { deleteMedia, deletePerson, removeParentLink, removePartnerLink, setProfilePhoto, updateAbout, uploadPhotos } from "@/app/actions/people";
import { kinship } from "@/lib/kinship";
import { About } from "@/components/people/About";
import { LifeLine, type Life } from "@/components/people/LifeLine";
import { PersonLink as Relative } from "@/components/people/PersonLink";
import { ProfileHead, ProfileLoading } from "@/components/people/ProfileHead";
import { PhotoGrid } from "@/components/photos/PhotoGrid";
import { ConfirmButton } from "@/components/people/ConfirmButton";
import { PhotoUpload } from "@/components/people/PhotoUpload";
import { yearOf } from "@/lib/dates";
import { FamilyGraph } from "@/lib/tree-layout";
import { inArray } from "drizzle-orm";
import { linkMe, unlinkAccount } from "@/app/actions/family";
import { ChangeList } from "@/components/family/ChangeList";
import { RunButton } from "@/components/family/RunButton";
import { db, schema } from "@/db";
import { branchesContaining } from "@/lib/branches";
import { hasRole, requirePageUser } from "@/server/auth";
import { familyAccounts } from "@/server/members";
import { canApproveRequest, canEditDirectly, governingBranch, isFamilyHead, loadBranches, pendingForPerson } from "@/server/governance";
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
  const canDecideHere = await canApproveRequest(me, tree.id, governing?.id ?? null);
  const pending = await pendingForPerson(id);
  const visiblePending = canDecideHere ? pending : pending.filter((r) => r.cr.requestedBy === me.id);
  const linkedAccount = (await familyAccounts(tree.id)).find((a) => a.personId === id);
  // Family heads and owners can undo a wrong "this is me" (only an owner can unlink an owner).
  const canUnlink =
    !!linkedAccount &&
    linkedAccount.id !== me.id &&
    (me.role === "owner" || (linkedAccount.role !== "owner" && canDecideHere));
  const leaderIds = governing ? [governing.headUserId, governing.secondUserId].filter((x): x is string => !!x) : [];
  const leaderNames = leaderIds.length
    ? (await db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(inArray(schema.users.id, leaderIds))).map(
        (u) => u.name,
      )
    : [];
  const innermost = branchesContaining(branchList, id)[0];
  // A family head looking at their own profile can set the family's details here too.
  const ownHeadProfile = me.personId === id && (await isFamilyHead(me, tree.id));
  // Branches this person leads: their options live here, so a family head has one standard profile wherever it is opened from.
  const ledBranches = linkedAccount
    ? branchList.filter((b) => b.headUserId === linkedAccount.id || b.secondUserId === linkedAccount.id)
    : [];
  const graph = new FamilyGraph(data.people, data.families);
  const byId = new Map(data.people.map((p) => [p.id, p]));
  const name = displayName(person);
  const photoUrl = person.profileMediaId ? mediaUrl(person.profileMediaId) : null;

  const parentFams = graph.parentFamilies(id);
  const partnerFams = graph.partnerFamilies(id);
  const otherNames = [
    person.birthSurname && `Born ${person.givenName} ${person.birthSurname}`.trim(),
    person.nickname && `Known as “${person.nickname}”`,
  ].filter(Boolean);

  const PersonLink = ({ pid }: { pid: string }) => {
    const p = byId.get(pid);
    return p ? <Relative person={p} /> : null;
  };

  const toMe = me.personId ? kinship(graph, me.personId, id) : null;

  const thisYear = new Date().getUTCFullYear();
  const born = byId.get(id)?.birthYear ?? null;
  const lifeOf = (pid: string, relation: string): Life[] => {
    const p = byId.get(pid);
    if (!p?.birthYear) return [];
    const unsure = !p.isLiving && !p.deathYear;
    return [{ id: pid, name: p.name, photoUrl: p.photoUrl, relation, born: p.birthYear, died: p.deathYear ?? (unsure ? Math.min(thisYear, p.birthYear + 80) : null), unsure }];
  };
  const family = [
    ...graph.parents(id).flatMap((p) => lifeOf(p, "Parent")),
    ...graph.partners(id).flatMap((p) => lifeOf(p, "Partner")),
    ...graph.siblings(id).flatMap((p) => lifeOf(p, "Sibling")),
    ...graph.children(id).flatMap((p) => lifeOf(p, "Child")),
  ].slice(0, 9);
  const [mine] = lifeOf(id, "");
  const moments = events.flatMap((e) => {
    const year = yearOf(e.dateText);
    return year && born && e.type !== "birth" && e.type !== "death" ? [{ year, text: [EVENT_LABELS[e.type] ?? e.type, e.place].filter(Boolean).join(", ") }] : [];
  });

  return (
    <>
      <ProfileHead id={id} name={name} photoUrl={photoUrl} above={id === me.personId ? "You" : toMe ? `Your ${toMe}` : null}>
        <p className="mt-3 text-[17px] text-ink-2">{[byId.get(id)?.label, ...otherNames].filter(Boolean).join(" · ")}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          <Link href={`/tree?focus=${id}&selected=${id}`} className="btn-primary">
            See in the tree
          </Link>
          {canEdit && (
            <Link href={`/people/${id}/edit`} className="btn-secondary !bg-ink/8">
              Edit
            </Link>
          )}
          {!me.personId && !linkedAccount && <RunButton action={linkMe.bind(null, id)} label="This is me" className="btn-secondary !bg-ink/8" />}
        </div>
        {(innermost || (linkedAccount && linkedAccount.id !== me.id)) && (
          <p className="mt-5 text-sm text-muted">
            {innermost && (
              <Link className="hover:text-accent hover:underline" href={`/family/${innermost.id}`}>
                {byId.get(innermost.rootPersonId)?.name ?? "Unnamed"} branch
              </Link>
            )}
            {innermost && linkedAccount && linkedAccount.id !== me.id && " · "}
            {linkedAccount && linkedAccount.id !== me.id && `${linkedAccount.name}’s account`}
          </p>
        )}
        {canUnlink && (
          <div className="mt-2">
            <RunButton action={unlinkAccount.bind(null, id)} label={`Not ${linkedAccount!.name}? Unlink`} pendingLabel="Unlinking…" className="text-sm text-muted hover:text-danger hover:underline" />
          </div>
        )}
      </ProfileHead>

      <div className="mx-auto mt-10 flex w-full max-w-6xl flex-col gap-5 px-4 pb-16 md:mt-14 md:px-8">
        {sp.linking === "1" && (
          <p role="status" className="note">
            A family head will confirm that this is you. You’ll get a notice once they do.
          </p>
        )}
        {sp.pending === "1" && (
          <p role="status" className="note">
            Sent for approval{leaderNames.length ? ` to ${leaderNames.join(" and ")}` : ""}. It will show here once it’s approved.
          </p>
        )}
        {canEdit && !direct && leaderNames.length > 0 && (
          <p className="text-sm text-muted">Your changes to this person are sent to {leaderNames.join(" or ")} for approval.</p>
        )}

        {visiblePending.length > 0 && (
          <section className="card p-5 md:p-6">
            <h2 className="title-2">Waiting for approval</h2>
            <ChangeList items={visiblePending} canDecide={canDecideHere} meId={me.id} />
          </section>
        )}

        {(person.about || canEdit) && (
          <About
            text={person.about ?? ""}
            name={person.givenName || name}
            isMe={me.personId === id}
            canEdit={canEdit}
            asks={!direct}
            action={updateAbout.bind(null, id)}
          />
        )}

        {mine && (family.length > 0 || moments.length > 0) && mine.born < (mine.died ?? thisYear) && (
          <LifeLine key={id} me={mine} family={family} moments={moments} thisYear={thisYear} />
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="flex flex-col gap-5">
            <section className="card p-5 md:p-6" aria-labelledby="facts-h">
              <h2 id="facts-h" className="title-2">
                Life events
              </h2>
              {events.length ? (
                <ol className="mt-5 flex flex-col">
                  {events.map((e, i) => (
                    <li key={e.id} className="relative flex gap-4 pb-6 last:pb-0">
                      {i < events.length - 1 && (
                        <span aria-hidden="true" className="absolute top-5 -bottom-1.5 left-[5.25px] w-[1.5px] bg-line-strong" />
                      )}
                      <span aria-hidden="true" className="mt-1.5 h-3 w-3 shrink-0 rounded-full border-[3px] border-accent" />
                      <span className="min-w-0">
                        <span className="block text-sm text-muted">{EVENT_LABELS[e.type] ?? e.type}</span>
                        <span className="block text-lg leading-snug font-medium">{e.dateText || "Date unknown"}</span>
                        {e.place && <span className="block text-ink-2">{e.place}</span>}
                        {e.description && <span className="block text-sm text-muted">{e.description}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  No dates or places yet.{" "}
                  {canEdit && (
                    <>
                      <Link className="link" href={`/people/${id}/edit`}>
                        Add dates and places
                      </Link>
                      .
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
              <h2 id="photos-h" className="title-2">
                Photos and documents
              </h2>
              {photos.length > 0 && (
                <div className="mt-4">
                  <PhotoGrid
                    className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3"
                    photos={photos.map((m) => ({
                      id: m.id,
                      thumb: mediaUrl(m.id),
                      full: mediaUrl(m.id, "full"),
                      alt: `Photo of ${name}`,
                      isImage: m.mimeType.startsWith("image/"),
                      fileName: m.fileName,
                      caption: m.caption,
                      footer: canEdit && (
                        <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                          {m.mimeType.startsWith("image/") && person.profileMediaId !== m.id && (
                            <form action={setProfilePhoto.bind(null, id, m.id)}>
                              <button className="link cursor-pointer">Use as profile photo</button>
                            </form>
                          )}
                          {person.profileMediaId === m.id && <span className="text-muted">Profile photo</span>}
                          <ConfirmButton
                            action={deleteMedia.bind(null, m.id)}
                            label="Delete"
                            className="cursor-pointer text-danger hover:underline"
                            prompt="Delete?"
                            confirmLabel="Delete"
                          />
                        </div>
                      ),
                    }))}
                  />
                </div>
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
              <h2 id="family-h" className="title-2">
                Family
              </h2>

              <h3 className="mt-4 text-[15px] font-medium text-muted">Parents</h3>
              {parentFams.length ? (
                parentFams.map((f) => (
                  <div key={f.id} className="mt-1">
                    {[f.partner1Id, f.partner2Id]
                      .filter((p): p is string => !!p)
                      .map((p) => (
                        <PersonLink key={p} pid={p} />
                      ))}
                    {!f.partner1Id && !f.partner2Id && <p className="p-2 text-sm text-muted">Parents unknown</p>}
                    {canEdit && (
                      <div className="px-2">
                        <ConfirmButton
                          action={removeParentLink.bind(null, f.id, id)}
                          label="Unlink from these parents"
                          className="text-xs text-muted hover:text-danger hover:underline"
                          prompt="Unlink?"
                          confirmLabel="Unlink"
                        />
                      </div>
                    )}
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

              <h3 className="mt-5 text-[15px] font-medium text-muted">Partners and children</h3>
              {partnerFams.map((f) => {
                const other = f.partner1Id === id ? f.partner2Id : f.partner1Id;
                return (
                  <div key={f.id} className="mt-1">
                    {other ? <PersonLink pid={other} /> : <p className="p-2 text-sm text-muted">Partner unknown</p>}
                    {f.childIds.length > 0 && (
                      <div className="ml-6 border-l-[1.5px] border-line-strong pl-1">
                        {f.childIds.map((c) => (
                          <PersonLink key={c} pid={c} />
                        ))}
                      </div>
                    )}
                    {canEdit && (
                      <div className="flex flex-wrap gap-3 px-2 pt-1 text-xs">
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
                      </div>
                    )}
                  </div>
                );
              })}
              {canEdit && (
                <div className="mt-2 flex flex-wrap gap-4 px-2 text-sm">
                  <Link href={`/people/new?relation=partner&of=${id}`} className="link">
                    + Add partner
                  </Link>
                  {partnerFams.length === 0 && (
                    <Link href={`/people/new?relation=child&of=${id}`} className="link">
                      + Add child
                    </Link>
                  )}
                </div>
              )}

              <h3 className="mt-5 text-[15px] font-medium text-muted">Siblings</h3>
              {graph.siblings(id).map((s) => (
                <PersonLink key={s} pid={s} />
              ))}
              {canEdit && (
                <Link href={`/people/new?relation=sibling&of=${id}`} className="link mt-1 block px-2 text-sm">
                  + Add sibling
                </Link>
              )}
            </section>
          </aside>
        </div>

        {ownHeadProfile && (
          <section className="card p-5 md:p-6" aria-labelledby="family-details-h">
            <h2 id="family-details-h" className="title-2">
              Your family
            </h2>
            <p className="mt-1 mb-4 text-sm text-muted">
              As a family head, you set how your family appears to people searching for their surname. They see only this, never the tree.
            </p>
            <FamilyForm name={tree.name} surname={tree.surname ?? ""} origin={tree.origin ?? ""} canEdit />
          </section>
        )}

        {ledBranches.length > 0 && (
          <section className="mt-6 flex flex-col gap-10" aria-label="Family head">
            {ledBranches.map((b) => (
              <BranchPanel key={b.id} branchId={b.id} onProfile />
            ))}
          </section>
        )}
        {canEdit && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] px-6 py-5">
            <div>
              <h2 className="font-semibold">Delete {name}</h2>
              <p className="text-sm text-muted">Removes this person, their events and links. Their relatives stay in the tree.</p>
            </div>
            <ConfirmButton action={deletePerson.bind(null, id)} label="Delete person" prompt="Delete for good?" confirmLabel="Delete" />
          </section>
        )}
      </div>
    </>
  );
}

export default function PersonPage(props: PageProps<"/people/[id]">) {
  return (
    <main>
      <Suspense fallback={<ProfileLoading />}>
        <ProfileContent params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
