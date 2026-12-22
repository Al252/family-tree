"use server";

import { and, eq, or } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/server/auth";
import { gateChange } from "@/server/governance";
import { fieldsFromForm, readPerson, validatePerson } from "@/server/mutations";
import { RELATIONS, type Relation } from "@/server/relations";
import { saveUpload } from "@/server/storage";
import { displayName, getTree } from "@/server/tree";

/**
 * Tree edits. Each one goes through gateChange: it applies at once when the user may make it,
 * or waits for the family head of the person's branch to approve it.
 * Adding photos, captions, tags and profile photos always applies at once.
 */

const { people, families, media, mediaPeople } = schema;

export interface FormState {
  error?: string;
}

const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const opt = (fd: FormData, k: string) => str(fd, k) || null;

const UUID = /^[0-9a-f-]{36}$/i;
const notFound = () => new Error("Not found in this family.");

/** Every id that comes from the browser must belong to the signed-in member's family. */
async function assertPeople(treeId: string, ...ids: (string | null | undefined)[]) {
  for (const id of ids) {
    if (!id) continue;
    if (!UUID.test(id)) throw notFound();
    const [p] = await db.select({ id: people.id }).from(people).where(and(eq(people.id, id), eq(people.treeId, treeId)));
    if (!p) throw notFound();
  }
}

async function assertFamily(treeId: string, familyId: string | null | undefined) {
  if (!familyId) return;
  if (!UUID.test(familyId)) throw notFound();
  const [f] = await db.select({ id: families.id }).from(families).where(and(eq(families.id, familyId), eq(families.treeId, treeId)));
  if (!f) throw notFound();
}

async function assertMedia(treeId: string, mediaId: string) {
  if (!UUID.test(mediaId)) throw notFound();
  const [m] = await db.select({ id: media.id }).from(media).where(and(eq(media.id, mediaId), eq(media.treeId, treeId)));
  if (!m) throw notFound();
}

async function nameOf(personId: string | null) {
  if (!personId) return "someone";
  const [p] = await db.select().from(people).where(eq(people.id, personId));
  return p ? displayName(p) : "someone";
}

const RELATION_WORDS: Record<Relation, string> = { parent: "a parent", child: "a child", partner: "a partner", sibling: "a sibling" };

export async function createPerson(_prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const tree = await getTree();
  const fields = fieldsFromForm(fd);
  const relation = str(fd, "relation") as Relation;
  const of = opt(fd, "of");
  const existingId = opt(fd, "existingId");
  if (of && !RELATIONS.includes(relation)) return { error: "Unknown relationship." };
  try {
    await assertPeople(tree.id, of, existingId);
    await assertFamily(tree.id, opt(fd, "familyId"));
  } catch (e) {
    return { error: (e as Error).message };
  }
  if (!existingId) {
    const err = validatePerson(readPerson(fields));
    if (err) return { error: err };
  }
  // "Add myself": the new person becomes this account's person.
  const linkUserId = str(fd, "me") === "1" && !user.personId ? user.id : null;
  const who = existingId ? await nameOf(existingId) : displayName(readPerson(fields));
  const summary = of ? `add ${who} as ${RELATION_WORDS[relation]} of ${await nameOf(of)}` : `add ${who}`;

  let outcome: Awaited<ReturnType<typeof gateChange>>;
  try {
    outcome = await gateChange(user, tree.id, { kind: "createPerson", personId: of, payload: { fields, linkUserId }, summary });
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not save." };
  }
  revalidatePath("/", "layout");
  if (outcome.queued) redirect(`/people/${of}?pending=1`);
  const newId = outcome.result!;
  redirect(of ? `/tree?focus=${of}&selected=${newId}` : `/tree?focus=${newId}`);
}

export async function updatePerson(id: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const tree = await getTree();
  await assertPeople(tree.id, id);
  const fields = fieldsFromForm(fd);
  const err = validatePerson(readPerson(fields));
  if (err) return { error: err };
  const outcome = await gateChange(user, tree.id, {
    kind: "updatePerson",
    personId: id,
    payload: { personId: id, fields },
    summary: `edit ${await nameOf(id)}’s details`,
    selfEdit: true,
  });
  revalidatePath("/", "layout");
  redirect(`/people/${id}${outcome.queued ? "?pending=1" : ""}`);
}

export async function deletePerson(id: string) {
  const user = await requireUser();
  const tree = await getTree();
  await assertPeople(tree.id, id);
  const outcome = await gateChange(user, tree.id, { kind: "deletePerson", personId: id, payload: { personId: id }, summary: `delete ${await nameOf(id)} from the tree` });
  revalidatePath("/", "layout");
  redirect(outcome.queued ? `/people/${id}?pending=1` : "/tree");
}

async function familyPartners(familyId: string) {
  const [f] = await db.select().from(families).where(eq(families.id, familyId));
  return f;
}

export async function removeParentLink(familyId: string, childId: string) {
  const user = await requireUser();
  const tree = await getTree();
  await assertFamily(tree.id, familyId);
  await assertPeople(tree.id, childId);
  await gateChange(user, tree.id, {
    kind: "removeParentLink",
    personId: childId,
    payload: { familyId, childId },
    summary: `unlink ${await nameOf(childId)} from their parents`,
  });
  revalidatePath("/", "layout");
}

export async function removePartnerLink(familyId: string, personId: string) {
  const user = await requireUser();
  const tree = await getTree();
  await assertFamily(tree.id, familyId);
  await assertPeople(tree.id, personId);
  const f = await familyPartners(familyId);
  const other = f ? (f.partner1Id === personId ? f.partner2Id : f.partner1Id) : null;
  await gateChange(user, tree.id, {
    kind: "removePartnerLink",
    personId,
    payload: { familyId, personId },
    summary: `unlink ${await nameOf(personId)} as ${other ? `${await nameOf(other)}’s` : "a"} partner`,
  });
  revalidatePath("/", "layout");
}

export async function setFamilyType(familyId: string, type: "married" | "partners" | "divorced" | "unknown") {
  const user = await requireUser();
  const tree = await getTree();
  await assertFamily(tree.id, familyId);
  const f = await familyPartners(familyId);
  const pid = f?.partner1Id ?? f?.partner2Id ?? null;
  await gateChange(user, tree.id, { kind: "setFamilyType", personId: pid, payload: { familyId, type }, summary: `mark ${await nameOf(pid)}’s partnership as ${type}` });
  revalidatePath("/", "layout");
}

export async function setChildRelation(familyId: string, childId: string, relation: "biological" | "adopted" | "step" | "foster") {
  const user = await requireUser();
  const tree = await getTree();
  await assertFamily(tree.id, familyId);
  await assertPeople(tree.id, childId);
  await gateChange(user, tree.id, {
    kind: "setChildRelation",
    personId: childId,
    payload: { familyId, childId, relation },
    summary: `mark ${await nameOf(childId)} as a ${relation} child`,
  });
  revalidatePath("/", "layout");
}

export async function uploadPhotos(personId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  await requireUser();
  const tree = await getTree();
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  const caption = opt(fd, "caption");
  const [person] = UUID.test(personId) ? await db.select().from(people).where(and(eq(people.id, personId), eq(people.treeId, tree.id))) : [];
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
  const tree = await getTree();
  await assertPeople(tree.id, personId);
  if (mediaId) await assertMedia(tree.id, mediaId);
  await db.update(people).set({ profileMediaId: mediaId, updatedAt: new Date() }).where(eq(people.id, personId));
  revalidatePath("/", "layout");
}

export async function tagPerson(mediaId: string, fd: FormData) {
  await requireUser();
  const tree = await getTree();
  const personId = str(fd, "personId");
  await assertMedia(tree.id, mediaId);
  await assertPeople(tree.id, personId);
  if (personId) await db.insert(mediaPeople).values({ mediaId, personId }).onConflictDoNothing();
  revalidatePath("/", "layout");
}

export async function untagPerson(mediaId: string, personId: string) {
  await requireUser();
  await assertMedia((await getTree()).id, mediaId);
  await db.delete(mediaPeople).where(and(eq(mediaPeople.mediaId, mediaId), eq(mediaPeople.personId, personId)));
  revalidatePath("/", "layout");
}

export async function deleteMedia(mediaId: string) {
  const user = await requireUser();
  const tree = await getTree();
  if (!UUID.test(mediaId)) return;
  const [m] = await db.select().from(media).where(and(eq(media.id, mediaId), eq(media.treeId, tree.id)));
  if (!m) return;
  const [tag] = await db.select({ personId: mediaPeople.personId }).from(mediaPeople).where(eq(mediaPeople.mediaId, mediaId)).limit(1);
  const who = tag ? await nameOf(tag.personId) : null;
  await gateChange(user, tree.id, {
    kind: "deleteMedia",
    personId: tag?.personId ?? null,
    payload: { mediaId },
    summary: `delete the photo “${m.caption ?? m.fileName ?? "untitled"}”${who ? ` of ${who}` : ""}`,
  });
  revalidatePath("/", "layout");
}

export async function updateCaption(mediaId: string, fd: FormData) {
  await requireUser();
  await assertMedia((await getTree()).id, mediaId);
  await db.update(media).set({ caption: opt(fd, "caption"), updatedAt: new Date() }).where(eq(media.id, mediaId));
  revalidatePath("/", "layout");
}

/** Ids of families where the person is a partner, with the other partner's id, for the "add child with…" picker. */
export async function partnerFamiliesOf(personId: string) {
  await requireUser("viewer");
  const tree = await getTree();
  return db
    .select({ id: families.id, partner1Id: families.partner1Id, partner2Id: families.partner2Id })
    .from(families)
    .where(and(eq(families.treeId, tree.id), or(eq(families.partner1Id, personId), eq(families.partner2Id, personId))));
}

