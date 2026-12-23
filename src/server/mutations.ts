import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { parseFuzzyDate } from "@/lib/dates";
import { RELATIONS, link, pruneFamilies, unlinkChild, unlinkPartner, type Relation } from "@/server/relations";
import { deleteStored } from "@/server/storage";

/** The record is already gone by now, so a storage hiccup is logged rather than shown as a failed edit. */
const removeFiles = (...keys: (string | null)[]) => deleteStored(...keys).catch((e) => console.error("Could not delete stored files:", e));

/**
 * The tree edits themselves, separate from who may make them: server actions call these directly,
 * or store the same payload as a change request that a family head approves later.
 */

const { people, events, families, familyChildren, media, mediaPeople, treeMembers } = schema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

/** A person form's fields as plain strings, so they can be saved as JSON and replayed. */
export type Fields = Record<string, string>;

export function fieldsFromForm(fd: FormData): Fields {
  const out: Fields = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) out[k] = v.trim();
  return out;
}

const str = (f: Fields, k: string) => (f[k] ?? "").trim();
const opt = (f: Fields, k: string) => str(f, k) || null;

export function readPerson(f: Fields) {
  const sex = str(f, "sex");
  const living = str(f, "living");
  return {
    givenName: str(f, "givenName"),
    surname: str(f, "surname"),
    birthSurname: opt(f, "birthSurname"),
    nickname: opt(f, "nickname"),
    sex: (sex === "male" || sex === "female" ? sex : "unknown") as "male" | "female" | "unknown",
    isLiving: living === "yes" ? true : living === "no" ? false : null,
    notes: opt(f, "notes"),
  };
}

export function validatePerson(p: ReturnType<typeof readPerson>): string | null {
  if (!p.givenName && !p.surname && !p.nickname) return "Enter at least a first name or a surname.";
  return null;
}

async function setVitalEvent(tx: Tx, treeId: string, personId: string, type: "birth" | "death", dateText: string | null, place: string | null) {
  const [existing] = await tx
    .select({ id: events.id })
    .from(events)
    .where(and(eq(events.personId, personId), eq(events.type, type)))
    .limit(1);
  if (!dateText && !place) {
    if (existing) await tx.delete(events).where(eq(events.id, existing.id));
    return;
  }
  const parsed = parseFuzzyDate(dateText);
  const values = {
    dateText,
    place,
    dateStart: parsed?.start ?? null,
    dateEnd: parsed?.end ?? null,
    dateQualifier: parsed?.qualifier ?? null,
    updatedAt: new Date(),
  };
  if (existing) await tx.update(events).set(values).where(eq(events.id, existing.id));
  else await tx.insert(events).values({ treeId, personId, type, ...values });
}

/** Add a new person (or link an existing one) as a relative of `of`. `linkUserId` makes it that account's person. */
export async function applyCreatePerson(treeId: string, f: Fields, linkUserId?: string | null): Promise<string> {
  const relation = str(f, "relation") as Relation;
  const of = opt(f, "of");
  const familyId = opt(f, "familyId");
  const existingId = opt(f, "existingId");
  if (of && !RELATIONS.includes(relation)) throw new Error("Unknown relationship.");
  return db.transaction(async (tx) => {
    let id: string;
    if (existingId) {
      id = existingId;
    } else {
      const data = readPerson(f);
      const err = validatePerson(data);
      if (err) throw new Error(err);
      const [row] = await tx.insert(people).values({ treeId, ...data }).returning({ id: people.id });
      id = row.id;
      await setVitalEvent(tx, treeId, id, "birth", opt(f, "birthDate"), opt(f, "birthPlace"));
      await setVitalEvent(tx, treeId, id, "death", opt(f, "deathDate"), opt(f, "deathPlace"));
    }
    if (of) await link(tx, treeId, relation, of, id, familyId);
    if (linkUserId) {
      const [taken] = await tx.select({ id: treeMembers.userId }).from(treeMembers).where(eq(treeMembers.personId, id));
      if (!taken) await tx.update(treeMembers).set({ personId: id }).where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.userId, linkUserId)));
    }
    return id;
  });
}

export async function applyUpdatePerson(treeId: string, id: string, f: Fields) {
  const data = readPerson(f);
  const err = validatePerson(data);
  if (err) throw new Error(err);
  await db.transaction(async (tx) => {
    await tx.update(people).set({ ...data, updatedAt: new Date() }).where(and(eq(people.id, id), eq(people.treeId, treeId)));
    await setVitalEvent(tx, treeId, id, "birth", opt(f, "birthDate"), opt(f, "birthPlace"));
    await setVitalEvent(tx, treeId, id, "death", opt(f, "deathDate"), opt(f, "deathPlace"));
  });
}

export async function applyDeletePerson(treeId: string, id: string) {
  const photos = await db
    .select({ id: media.id, storageKey: media.storageKey, thumbKey: media.thumbKey })
    .from(media)
    .innerJoin(mediaPeople, eq(mediaPeople.mediaId, media.id))
    .where(eq(mediaPeople.personId, id));
  await db.transaction(async (tx) => {
    await tx.update(families).set({ partner1Id: null }).where(eq(families.partner1Id, id));
    await tx.update(families).set({ partner2Id: null }).where(eq(families.partner2Id, id));
    await tx.delete(people).where(and(eq(people.id, id), eq(people.treeId, treeId)));
    await pruneFamilies(tx, treeId);
  });
  // Photos that no longer show anyone are removed too.
  for (const p of photos) {
    const still = await db.select().from(mediaPeople).where(eq(mediaPeople.mediaId, p.id)).limit(1);
    if (!still.length) {
      await db.delete(media).where(eq(media.id, p.id));
      await removeFiles(p.storageKey, p.thumbKey);
    }
  }
}

export async function applyRemoveParentLink(treeId: string, familyId: string, childId: string) {
  await db.transaction(async (tx) => {
    await unlinkChild(tx, familyId, childId);
    await pruneFamilies(tx, treeId);
  });
}

export async function applyRemovePartnerLink(treeId: string, familyId: string, personId: string) {
  await db.transaction(async (tx) => {
    await unlinkPartner(tx, familyId, personId);
    await pruneFamilies(tx, treeId);
  });
}

export const FAMILY_TYPES = ["married", "partners", "divorced", "unknown"] as const;
export const CHILD_RELATIONS = ["biological", "adopted", "step", "foster"] as const;

export async function applySetFamilyType(familyId: string, type: (typeof FAMILY_TYPES)[number]) {
  if (!FAMILY_TYPES.includes(type)) throw new Error("Unknown relationship type.");
  await db.update(families).set({ type, updatedAt: new Date() }).where(eq(families.id, familyId));
}

export async function applySetChildRelation(familyId: string, childId: string, relation: (typeof CHILD_RELATIONS)[number]) {
  if (!CHILD_RELATIONS.includes(relation)) throw new Error("Unknown relationship type.");
  await db
    .update(familyChildren)
    .set({ relation })
    .where(and(eq(familyChildren.familyId, familyId), eq(familyChildren.childId, childId)));
}

export async function applyDeleteMedia(mediaId: string) {
  const [m] = await db.select().from(media).where(eq(media.id, mediaId));
  if (!m) return;
  await db.update(people).set({ profileMediaId: null }).where(eq(people.profileMediaId, mediaId));
  await db.delete(media).where(eq(media.id, mediaId));
  await removeFiles(m.storageKey, m.thumbKey);
}

export async function applyLinkAccount(treeId: string, userId: string, personId: string) {
  await db.transaction(async (tx) => {
    const [taken] = await tx.select({ id: treeMembers.userId }).from(treeMembers).where(eq(treeMembers.personId, personId));
    if (taken && taken.id !== userId) throw new Error("Someone else’s account is already linked to this person.");
    await tx.update(treeMembers).set({ personId }).where(and(eq(treeMembers.treeId, treeId), eq(treeMembers.userId, userId)));
  });
}
