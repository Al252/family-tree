import "server-only";
import { and, asc, desc, eq, inArray, isNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { PrivacyRequest } from "@/db/schema";
import { ANSWER_DAYS, CLOSED_DAYS, UNCONFIRMED_DAYS } from "@/lib/legal";
import { FamilyGraph } from "@/lib/tree-layout";
import { emailEnabled, sendEmail } from "@/server/email";
import { familyHeads } from "@/server/governance";
import { siteOperatorId } from "@/server/members";
import { applyDeletePerson } from "@/server/mutations";
import { notify } from "@/server/notices";
import { hashToken, newLinkToken } from "@/server/passwords";
import { loadGraph } from "@/server/tree";

/**
 * Requests from the public removal page. The sender may have no account, so they prove their address by email,
 * and are never told whether a person or tree exists. One account, the site's operator, handles them all.
 */

const { people, privacyRequests, trees } = schema;
const DAY = 24 * 60 * 60_000;
const ago = (days: number) => new Date(Date.now() - days * DAY);

export type NewRequest = Pick<PrivacyRequest, "kind" | "about" | "personName" | "familyName" | "details" | "requesterName" | "requesterEmail">;

/** Save a request and email a link to confirm it. Without email set up it opens at once, marked unconfirmed. Throws if the email can't be sent. */
export async function fileRequest(r: NewRequest) {
  if (!emailEnabled()) {
    await db.insert(privacyRequests).values({ ...r, status: "open" });
    await tellOperator();
    return;
  }
  const { token, hash } = newLinkToken();
  const [row] = await db.insert(privacyRequests).values({ ...r, status: "unconfirmed", tokenHash: hash }).returning({ id: privacyRequests.id });
  try {
    // Nothing they typed goes in here: anyone can enter someone else's address.
    await sendEmail({
      to: r.requesterEmail,
      subject: "Confirm your privacy request",
      paragraphs: ["Someone used this address to send a privacy request to Family Tree. If that was you, confirm it and we’ll start on it."],
      action: { label: "Confirm my request", path: `/removal/${token}` },
      footer: `This link works for ${UNCONFIRMED_DAYS} days. If it wasn’t you, ignore this email and the request will be deleted.`,
    });
  } catch (e) {
    await db.delete(privacyRequests).where(eq(privacyRequests.id, row.id));
    throw e;
  }
}

const unconfirmed = (token: string) =>
  and(eq(privacyRequests.tokenHash, hashToken(token)), eq(privacyRequests.status, "unconfirmed"), sql`${privacyRequests.createdAt} > ${ago(UNCONFIRMED_DAYS)}`);

export async function isWaitingToConfirm(token: string) {
  const [r] = await db.select({ id: privacyRequests.id }).from(privacyRequests).where(unconfirmed(token));
  return !!r;
}

export async function confirmRequest(token: string): Promise<boolean> {
  const [r] = await db
    .update(privacyRequests)
    .set({ status: "open", confirmedAt: new Date(), tokenHash: null })
    .where(unconfirmed(token))
    .returning({ id: privacyRequests.id });
  if (!r) return false;
  await tellOperator();
  return true;
}

async function tellOperator() {
  await notify(null, [await siteOperatorId()], `Someone sent a privacy request. Answer it within ${ANSWER_DAYS} days.`, "/requests", { important: true });
}

export const dueDate = (r: Pick<PrivacyRequest, "confirmedAt" | "createdAt">) => new Date(+(r.confirmedAt ?? r.createdAt) + ANSWER_DAYS * DAY);

export async function countOpenRequests() {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(privacyRequests).where(eq(privacyRequests.status, "open"));
  return r.n;
}

export async function listRequests() {
  const [open, closed] = await Promise.all([
    db.select().from(privacyRequests).where(eq(privacyRequests.status, "open")).orderBy(asc(privacyRequests.createdAt)),
    db.select().from(privacyRequests).where(eq(privacyRequests.status, "closed")).orderBy(desc(privacyRequests.closedAt)).limit(20),
  ]);
  return { open, closed };
}

async function openRequest(id: string) {
  const [r] = await db.select().from(privacyRequests).where(and(eq(privacyRequests.id, id), eq(privacyRequests.status, "open")));
  if (!r) throw new Error("This request was already answered.");
  return r;
}

/** People in any family whose name is close to the one given, best match first. */
async function matchIds(r: PrivacyRequest) {
  const names = [
    sql`concat_ws(' ', ${people.givenName}, ${people.surname})`,
    sql`concat_ws(' ', ${people.givenName}, ${people.birthSurname})`,
    sql`concat_ws(' ', ${people.nickname}, ${people.surname})`,
  ];
  const score = sql<number>`greatest(${sql.join(names.map((n) => sql`similarity(${n}, ${r.personName})`), sql`, `)})`;
  return db
    .select({ id: people.id, treeId: people.treeId, tree: trees.name, origin: trees.origin })
    .from(people)
    .innerJoin(trees, eq(trees.id, people.treeId))
    .where(sql`${score} >= 0.5`)
    .orderBy(sql`${score} + similarity(concat_ws(' ', ${trees.name}, ${trees.surname}), ${r.familyName ?? ""}) desc`, asc(people.id))
    .limit(20);
}

/** Matches with just enough to tell people who share a name apart. */
export async function findMatches(r: PrivacyRequest) {
  const rows = await matchIds(r);
  const graphs = new Map<string, FamilyGraph>();
  const details = new Map<string, Awaited<ReturnType<typeof loadGraph>>["people"][number]>();
  for (const treeId of new Set(rows.map((m) => m.treeId))) {
    const data = await loadGraph(treeId);
    graphs.set(treeId, new FamilyGraph(data.people, data.families));
    for (const p of data.people) details.set(p.id, p);
  }
  return rows.flatMap((m) => {
    const p = details.get(m.id);
    if (!p) return [];
    const g = graphs.get(m.treeId)!;
    const names = (ids: (string | null)[]) => [...new Set(ids)].flatMap((id) => (id && id !== m.id && details.get(id)?.name) || []);
    return [
      {
        ...m,
        name: p.name,
        born: [p.birthText, p.birthPlace].filter(Boolean).join(", "),
        isLiving: p.isLiving,
        parents: names(g.parentFamilies(m.id).flatMap((f) => [f.partner1Id, f.partner2Id])),
        partners: names(g.partnerFamilies(m.id).flatMap((f) => [f.partner1Id, f.partner2Id])),
        asked: r.askedTreeIds.includes(m.treeId),
      },
    ];
  });
}

export type Match = Awaited<ReturnType<typeof findMatches>>[number];

async function matchIn(r: PrivacyRequest, personId: string) {
  const m = (await matchIds(r)).find((x) => x.id === personId);
  if (!m) throw new Error("That person isn’t on the tree any more.");
  return m;
}

const headIds = async (treeId: string) => (await familyHeads(treeId)).map((h) => h.id);

const ASK: Record<string, string> = {
  remove: "asked for this person to be taken off your tree. If that’s right, delete them from their profile",
  correct: "asked for this person’s details to be corrected. Please check them",
  copy: "asked for a copy of what your tree says about this person. Please check it’s right",
  other: "asked us about this person’s details on your tree. Please check them",
};

/** Ask the family's heads to deal with it. They aren't told who asked, or what they wrote. */
export async function askFamily(requestId: string, personId: string) {
  const r = await openRequest(requestId);
  const m = await matchIn(r, personId);
  const heads = await headIds(m.treeId);
  if (!heads.length) throw new Error("This family has no heads to ask.");
  await notify(m.treeId, heads, `Someone ${ASK[r.kind] ?? ASK.other}.`, `/people/${personId}`, { important: true });
  await db
    .update(privacyRequests)
    .set({ askedTreeIds: [...new Set([...r.askedTreeIds, m.treeId])] })
    .where(eq(privacyRequests.id, r.id));
}

/** Take the person off the tree, whichever family it is. Only people who match an open removal request can be removed this way. */
export async function removeMatch(requestId: string, personId: string) {
  const r = await openRequest(requestId);
  if (r.kind !== "remove") throw new Error("They didn’t ask for this person to be removed.");
  const m = await matchIn(r, personId);
  await applyDeletePerson(m.treeId, personId);
  await notify(m.treeId, await headIds(m.treeId), "We took someone off your tree after a privacy request.", "/tree", { important: true });
}

/** Email the answer and close the request. It stays open if the email can't be sent. */
export async function answerRequest(requestId: string, reply: string) {
  const r = await openRequest(requestId);
  if (emailEnabled()) {
    await sendEmail({
      to: r.requesterEmail,
      subject: "About your privacy request",
      paragraphs: [`Hello ${r.requesterName},`, ...reply.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)],
      footer: "You get this because you sent a privacy request to Family Tree. Reply to this email if something isn’t right.",
    });
  }
  await db.update(privacyRequests).set({ status: "closed", reply, closedAt: new Date() }).where(eq(privacyRequests.id, r.id));
}

/** The daily run: drop old requests, and remind the operator once, a week before one is due. */
export async function tidyPrivacyRequests() {
  await db.delete(privacyRequests).where(and(eq(privacyRequests.status, "unconfirmed"), lt(privacyRequests.createdAt, ago(UNCONFIRMED_DAYS))));
  await db.delete(privacyRequests).where(and(eq(privacyRequests.status, "closed"), lt(privacyRequests.closedAt, ago(CLOSED_DAYS))));
  const operator = await siteOperatorId();
  if (!operator) return;
  const due = await db
    .select({ id: privacyRequests.id })
    .from(privacyRequests)
    .where(
      and(
        eq(privacyRequests.status, "open"),
        isNull(privacyRequests.remindedAt),
        sql`coalesce(${privacyRequests.confirmedAt}, ${privacyRequests.createdAt}) < ${ago(ANSWER_DAYS - 7)}`,
      ),
    );
  if (!due.length) return;
  await notify(null, [operator], `${due.length === 1 ? "A privacy request is" : `${due.length} privacy requests are`} due an answer within a week.`, "/requests", { important: true });
  await db.update(privacyRequests).set({ remindedAt: new Date() }).where(inArray(privacyRequests.id, due.map((d) => d.id)));
}
