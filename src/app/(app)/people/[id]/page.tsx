/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { Suspense } from "react";
import { HoppingBird } from "@/components/PageHero";
import { notFound } from "next/navigation";
import { deleteMedia, deletePerson, removeParentLink, removePartnerLink, setProfilePhoto, uploadPhotos } from "@/app/actions/people";
import { Avatar } from "@/components/Avatar";
import { Bird } from "@/components/Bird";
import { birdFor } from "@/lib/birds";
import { kinship } from "@/lib/kinship";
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
  const living = inferLiving(
    person.isLiving,
    events.some((e) => e.type === "death"),
    events.find((e) => e.type === "birth")?.dateText,
  );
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
      <Link href={`/people/${pid}`} className="hop-on-hover flex items-center gap-3 rounded-2xl p-2 hover:bg-accent-soft">
        <span className="hop-target">
          <Avatar name={p.name} photoUrl={p.photoUrl} size={46} living={p.isLiving} />
        </span>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{p.name}</span>
          {p.label && <span className="block text-xs text-muted">{p.label}</span>}
        </span>
      </Link>
    );
  };

  const look = birdFor(name);
  const toMe = me.personId ? kinship(graph, me.personId, id) : null;
  const relativesCount = graph.parents(id).length + graph.partners(id).length + graph.children(id).length + graph.siblings(id).length;

  return (
    <>
      <header className="relative overflow-hidden" style={{ background: look.field }}>
        <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col items-center gap-x-10 gap-y-3 px-4 pt-6 pb-14 text-center sm:flex-row sm:items-end sm:text-left md:px-8 md:pt-8 md:pb-16">
          <div className="hop-on-hover blinks relative h-44 w-52 shrink-0 md:h-56 md:w-64">
            <svg viewBox="0 0 256 60" className="absolute inset-x-0 bottom-0 overflow-visible" fill="none" aria-hidden="true">
              <path d="M-14 30C70 14 180 18 268 26" stroke="#5f3b26" strokeWidth="19" strokeLinecap="round" />
              <path d="M-14 30C70 14 180 18 268 26" stroke="#94623f" strokeWidth="16" strokeLinecap="round" />
              <path d="M-10 26C70 10 180 14 262 22" stroke="#c08a5c" strokeWidth="4" strokeLinecap="round" />
              {[
                [-10, 34, 130, 1.6],
                [6, 34, 80, 1.3],
                [262, 28, -24, 1.6],
                [252, 32, 48, 1.4],
              ].map(([x, y, turn, k], i) => (
                <path
                  key={i}
                  d="M0 0C4 -10 17 -13 26 -6C20 5 8 8 0 0Z"
                  fill={i % 2 ? "#46b86a" : "#238a50"}
                  transform={`translate(${x} ${y}) rotate(${turn}) scale(${k})`}
                />
              ))}
            </svg>
            {photoUrl ? (
              <span className="hop-target absolute bottom-7 left-1/2 -ml-[72px] block w-36 origin-bottom md:bottom-9 md:-ml-22 md:w-44">
                <img
                  src={photoUrl}
                  alt={`Photo of ${name}`}
                  className="h-36 w-36 rounded-full border-[6px] border-white object-cover md:h-44 md:w-44"
                />
                <span className="absolute -right-8 -bottom-1">
                  <Bird name={name} size={68} flip plain={!living} />
                </span>
              </span>
            ) : (
              <span className="hop-target absolute bottom-6 left-1/2 -ml-[76px] block w-[152px] origin-bottom md:bottom-8 md:-ml-24 md:w-48">
                <Bird name={name} size="100%" plain={!living} />
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 md:pb-3">
            <h1 className="font-display text-[40px] leading-[1.02] text-balance break-words md:text-6xl">{name}</h1>
            {otherNames.length > 0 && <p className="mt-2 font-bold">{otherNames.join(" · ")}</p>}
            <p className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
              {id === me.personId ? (
                <span className="chip bg-ink text-white">This is you</span>
              ) : (
                toMe && <span className="chip bg-ink text-white">Your {toMe}</span>
              )}
              <span className="chip bg-white/85">{living ? "Living" : "Remembered"}</span>
              {linkedAccount && linkedAccount.id !== me.id && <span className="chip bg-white/85">{linkedAccount.name}’s account</span>}
              {innermost && (
                <Link className="chip bg-white/85 hover:bg-white" href={`/family/${innermost.id}`}>
                  {byId.get(innermost.rootPersonId)?.name ?? "A"} branch
                </Link>
              )}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3 sm:justify-start">
              <Link href={`/tree?focus=${id}`} className="btn-primary">
                See in the tree
              </Link>
              {canEdit && (
                <Link href={`/people/${id}/edit`} className="btn-secondary">
                  Edit
                </Link>
              )}
              {!me.personId && !linkedAccount && <RunButton action={linkMe.bind(null, id)} label="This is me" className="btn-sun" />}
            </div>
          </div>
        </div>
        <svg
          viewBox="0 0 1200 60"
          preserveAspectRatio="none"
          className="absolute inset-x-0 -bottom-px h-7 w-full md:h-10"
          aria-hidden="true"
        >
          <path d="M0 60V20C160 54 400 58 620 34S1010 0 1200 30V60Z" fill="var(--color-surface)" />
        </svg>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 pt-3 pb-10 md:px-8">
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
            <h2 className="font-display text-[22px] leading-tight">Waiting for approval</h2>
            <ChangeList items={visiblePending} canDecide={canDecideHere} meId={me.id} />
          </section>
        )}

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex flex-col gap-6">
            <section className="card p-5 md:p-6" aria-labelledby="facts-h">
              <h2 id="facts-h" className="font-display text-[22px] leading-tight">
                Life events
              </h2>
              {events.length ? (
                <ol className="mt-5 flex flex-col">
                  {events.map((e, i) => (
                    <li key={e.id} className="relative flex gap-4 pb-6 last:pb-0">
                      {i < events.length - 1 && (
                        <span aria-hidden="true" className="absolute top-10 bottom-0 left-[21px] w-1.5 rounded-full bg-wood/35" />
                      )}
                      <span
                        aria-hidden="true"
                        className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full"
                        style={{ background: look.field }}
                      >
                        <EventIcon type={e.type} />
                      </span>
                      <span className="min-w-0 pt-0.5">
                        <span className="block text-sm font-bold text-muted">{EVENT_LABELS[e.type] ?? e.type}</span>
                        <span className="block text-lg leading-snug font-extrabold">{e.dateText || "Date unknown"}</span>
                        {e.place && <span className="block text-ink-2">{e.place}</span>}
                        {e.description && <span className="block text-sm text-muted">{e.description}</span>}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-3 text-sm text-muted">
                  This story is still in its shell.{" "}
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
              <h2 id="photos-h" className="font-display text-[22px] leading-tight">
                Photos and documents
              </h2>
              {photos.length > 0 && (
                <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {photos.map((m) => (
                    <li key={m.id} className="flex flex-col gap-2">
                      <a
                        href={mediaUrl(m.id, "full")}
                        target="_blank"
                        rel="noreferrer"
                        className="block overflow-hidden rounded-2xl bg-ground transition-transform duration-300 ease-spring hover:scale-103 hover:-rotate-1"
                      >
                        {m.mimeType.startsWith("image/") ? (
                          <img src={mediaUrl(m.id)} alt={m.caption ?? `Photo of ${name}`} className="aspect-square w-full object-cover" />
                        ) : (
                          <span className="flex aspect-square items-center justify-center p-3 text-center text-sm text-ink-2">
                            {m.fileName ?? "Document"}
                          </span>
                        )}
                      </a>
                      {m.caption && <p className="text-xs text-ink-2">{m.caption}</p>}
                      {canEdit && (
                        <div className="flex flex-wrap gap-2 text-xs">
                          {m.mimeType.startsWith("image/") && person.profileMediaId !== m.id && (
                            <form action={setProfilePhoto.bind(null, id, m.id)}>
                              <button className="link">Use as profile photo</button>
                            </form>
                          )}
                          {person.profileMediaId === m.id && <span className="text-muted">Profile photo</span>}
                          <ConfirmButton
                            action={deleteMedia.bind(null, m.id)}
                            label="Delete"
                            className="text-danger hover:underline"
                            prompt="Delete?"
                            confirmLabel="Delete"
                          />
                        </div>
                      )}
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
              <h2 id="family-h" className="font-display text-[22px] leading-tight">
                Family
                {relativesCount > 0 && (
                  <span className="chip ml-2 align-middle bg-accent-soft font-sans text-accent-strong">{relativesCount}</span>
                )}
              </h2>

              <h3 className="mt-4 text-[15px] font-extrabold">Parents</h3>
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

              <h3 className="mt-5 text-[15px] font-extrabold">Partners and children</h3>
              {partnerFams.map((f) => {
                const other = f.partner1Id === id ? f.partner2Id : f.partner1Id;
                return (
                  <div key={f.id} className="mt-2 rounded-3xl bg-ground p-2">
                    {other ? <PersonLink pid={other} /> : <p className="p-2 text-sm text-muted">Partner unknown</p>}
                    {f.childIds.length > 0 && (
                      <div className="ml-6 border-l-[5px] border-wood/35 pl-1">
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

              <h3 className="mt-5 text-[15px] font-extrabold">Siblings</h3>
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
            <h2 id="family-details-h" className="font-display text-[22px] leading-tight">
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
        {canEdit && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-[28px] bg-ground px-6 py-5">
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

const EVENT_PATHS: Record<string, string> = {
  birth: "M12 3C16 3 19.5 9.5 19.5 14.5S16 21 12 21S4.5 19.5 4.5 14.5S8 3 12 3ZM5 13l3.5-2 3 2.5 3.5-3 4 2.5",
  marriage: "M12 20S4 15 4 9.5A4 4 0 0 1 12 8a4 4 0 0 1 8 1.5C20 15 12 20 12 20Z",
  death: "M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6-5.4-3-5.4 3 1.2-6L3.3 9.3l6.1-.7Z",
};
/** An egg for a birth, a heart for a marriage, a star for a death, a leaf for the rest. */
function EventIcon({ type }: { type: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="25"
      fill="#fff"
      stroke="var(--color-ink)"
      strokeWidth="2.2"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <path d={EVENT_PATHS[type] ?? "M4 20C4 9 11 4 20 4C20 14 14 20 6.5 18M4 20L13 11"} />
    </svg>
  );
}

export default function PersonPage(props: PageProps<"/people/[id]">) {
  return (
    <main>
      <Suspense fallback={<HoppingBird />}>
        <ProfileContent params={props.params} searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}
