"use server";

import { and, eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { parseFuzzyDate } from "@/lib/dates";
import { requireUser } from "@/server/auth";
import { getTree } from "@/server/tree";
import { RELATIONS, link, pruneFamilies, unlinkChild, unlinkPartner, type Relation } from "@/server/relations";
import { deleteStored, saveUpload } from "@/server/storage";

const { people, events, families, familyChildren, media, mediaPeople } = schema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export interface FormState {
  error?: string;
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const opt = (fd: FormData, k: string) => str(fd, k) || null;

function readPerson(fd: FormData) {
  const sex = str(fd, "sex");
  const living = str(fd, "living");
  return {
    givenName: str(fd, "givenName"),
    surname: str(fd, "surname"),
    birthSurname: opt(fd, "birthSurname"),
    nickname: opt(fd, "nickname"),
    sex: (sex === "male" || sex === "female" ? sex : "unknown") as "male" | "female" | "unknown",
    isLiving: living === "yes" ? true : living === "no" ? false : null,
    notes: opt(fd, "notes"),
  };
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

function validate(p: ReturnType<typeof readPerson>): string | null {
  if (!p.givenName && !p.surname && !p.nickname) return "Enter at least a first name or a surname.";
  return null;
}

export async function createPerson(_prev: FormState, fd: FormData): Promise<FormState> {
  await requireUser();
  const tree = await getTree();
  const relation = str(fd, "relation") as Relation;
  const of = opt(fd, "of");
  const familyId = opt(fd, "familyId");
  const existingId = opt(fd, "existingId");
  if (of && !RELATIONS.includes(relation)) return { error: "Unknown relationship." };

  let newId: string;
  try {
    newId = await db.transaction(async (tx) => {
      let id: string;
      if (existingId) {
        id = existingId;
      } else {
        const data = readPerson(fd);
        const err = validate(data);
        if (err) throw new Error(err);
        const [row] = await tx.insert(people).values({ treeId: tree.id, ...data }).returning({ id: people.id });
        id = row.id;
        await setVitalEvent(tx, tree.id, id, "birth", opt(fd, "birthDate"), opt(fd, "birthPlace"));
        await setVitalEvent(tx, tree.id, id, "death", opt(fd, "deathDate"), opt(fd, "deathPlace"));
      }
      if (of) await link(tx, tree.id, relation, of, id, familyId);
      return id;
    });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save." };
  }
  revalidatePath("/", "layout");
  redirect(of ? `/tree?focus=${of}&selected=${newId}` : `/tree?focus=${newId}`);
}

export async function updatePerson(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireUser();
  const tree = await getTree();
  const data = readPerson(fd);
  const err = validate(data);
  if (err) return { error: err };
  await db.transaction(async (tx) => {
    await tx.update(people).set({ ...data, updatedAt: new Date() }).where(and(eq(people.id, id), eq(people.treeId, tree.id)));
    await setVitalEvent(tx, tree.id, id, "birth", opt(fd, "birthDate"), opt(fd, "birthPlace"));
    await setVitalEvent(tx, tree.id, id, "death", opt(fd, "deathDate"), opt(fd, "deathPlace"));
  });
  revalidatePath("/", "layout");
  redirect(`/people/${id}`);
}

export async function deletePerson(id: string) {
  await requireUser();
  const tree = await getTree();
  const photos = await db
    .select({ id: media.id, storageKey: media.storageKey, thumbKey: media.thumbKey })
    .from(media)
    .innerJoin(mediaPeople, eq(mediaPeople.mediaId, media.id))
    .where(eq(mediaPeople.personId, id));
  await db.transaction(async (tx) => {
    await tx.update(families).set({ partner1Id: null }).where(eq(families.partner1Id, id));
    await tx.update(families).set({ partner2Id: null }).where(eq(families.partner2Id, id));
    await tx.delete(people).where(and(eq(people.id, id), eq(people.treeId, tree.id)));
    await pruneFamilies(tx, tree.id);
  });
  // Photos that no longer show anyone are removed too.
  for (const p of photos) {
    const still = await db.select().from(mediaPeople).where(eq(mediaPeople.mediaId, p.id)).limit(1);
    if (!still.length) {
      await db.delete(media).where(eq(media.id, p.id));
      await deleteStored(p.storageKey, p.thumbKey);
    }
  }
  revalidatePath("/", "layout");
  redirect("/tree");
}

export async function removeParentLink(familyId: string, childId: string) {
  await requireUser();
  const tree = await getTree();
  await db.transaction(async (tx) => {
    await unlinkChild(tx, familyId, childId);
    await pruneFamilies(tx, tree.id);
  });
  revalidatePath("/", "layout");
}

export async function removePartnerLink(familyId: string, personId: string) {
  await requireUser();
  const tree = await getTree();
  await db.transaction(async (tx) => {
    await unlinkPartner(tx, familyId, personId);
    await pruneFamilies(tx, tree.id);
  });
  revalidatePath("/", "layout");
}

export async function setFamilyType(familyId: string, type: "married" | "partners" | "divorced" | "unknown") {
  await requireUser();
  await db.update(families).set({ type, updatedAt: new Date() }).where(eq(families.id, familyId));
  revalidatePath("/", "layout");
}

export async function setChildRelation(familyId: string, childId: string, relation: "biological" | "adopted" | "step" | "foster") {
  await requireUser();
  await db
    .update(familyChildren)
    .set({ relation })
    .where(and(eq(familyChildren.familyId, familyId), eq(familyChildren.childId, childId)));
  revalidatePath("/", "layout");
}

export async function uploadPhotos(personId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireUser();
  const tree = await getTree();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  const caption = opt(fd, "caption");
  const [person] = await db.select().from(people).where(eq(people.id, personId));
  if (!person) return { error: "Person not found." };
  try {
    for (const file of files) {
      const stored = await saveUpload(file);
      const [m] = await db
        .insert(media)
        .values({ treeId: tree.id, ...stored, fileName: file.name, caption })
        .returning({ id: media.id });
      await db.insert(mediaPeople).values({ mediaId: m.id, personId });
      if (!person.profileMediaId && stored.thumbKey) {
        await db.update(people).set({ profileMediaId: m.id }).where(eq(people.id, personId));
        person.profileMediaId = m.id;
      }
    }
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Upload failed." };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function setProfilePhoto(personId: string, mediaId: string | null) {
  await requireUser();
  await db.update(people).set({ profileMediaId: mediaId, updatedAt: new Date() }).where(eq(people.id, personId));
  revalidatePath("/", "layout");
}

export async function tagPerson(mediaId: string, fd: FormData) {
  await requireUser();
  const personId = str(fd, "personId");
  if (personId) await db.insert(mediaPeople).values({ mediaId, personId }).onConflictDoNothing();
  revalidatePath("/", "layout");
}

export async function untagPerson(mediaId: string, personId: string) {
  await requireUser();
  await db.delete(mediaPeople).where(and(eq(mediaPeople.mediaId, mediaId), eq(mediaPeople.personId, personId)));
  revalidatePath("/", "layout");
}

export async function deleteMedia(mediaId: string) {
  await requireUser();
  const [m] = await db.select().from(media).where(eq(media.id, mediaId));
  if (!m) return;
  await db.update(people).set({ profileMediaId: null }).where(eq(people.profileMediaId, mediaId));
  await db.delete(media).where(eq(media.id, mediaId));
  await deleteStored(m.storageKey, m.thumbKey);
  revalidatePath("/", "layout");
}

export async function updateCaption(mediaId: string, fd: FormData) {
  await requireUser();
  await db.update(media).set({ caption: opt(fd, "caption"), updatedAt: new Date() }).where(eq(media.id, mediaId));
  revalidatePath("/", "layout");
}

/** Ids of families where the person is a partner, with the other partner's id, for the "add child with…" picker. */
export async function partnerFamiliesOf(personId: string) {
  await requireUser("viewer");
  return db
    .select({ id: families.id, partner1Id: families.partner1Id, partner2Id: families.partner2Id })
    .from(families)
    .where(or(eq(families.partner1Id, personId), eq(families.partner2Id, personId)));
}

