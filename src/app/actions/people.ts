"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requireUser } from "@/server/auth";
import { canEditDirectly, gateChange, requestLink } from "@/server/governance";
import { ABOUT_MAX, fieldsFromForm, readPerson, validatePerson } from "@/server/mutations";
import { RELATIONS, type Relation } from "@/server/relations";
import { saveUpload } from "@/server/storage";
import { displayName, getTree } from "@/server/tree";

/**
 * Tree edits. Each one goes through gateChange: it applies at once when the user may make it,
 * or waits for the family head of the person's branch to approve it.
 * Adding photos and choosing a profile photo always apply at once.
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
  // "Add myself": the new person becomes this account's person, once someone confirms it (see requestLink).
  // If adding them needs approval anyway, approving it confirms the link too.
  const addingMe = str(fd, "me") === "1" && !user.personId;
  const creationQueued = !(await canEditDirectly(user, tree.id, of));
  const linkUserId = addingMe && creationQueued ? user.id : null;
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
  if (addingMe && (await requestLink(user, tree.id, newId, who)).queued) redirect(`/people/${newId}?linking=1`);
  redirect(of ? `/tree?focus=${of}${existingId ? `&selected=${newId}` : `&new=${newId}`}` : `/tree?focus=${newId}&new=${newId}`);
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

/** The "About" text, on its own, so saving it never overwrites someone else's edit to the other details. */
export async function updateAbout(id: string, text: string): Promise<{ error?: string; queued?: boolean }> {
  const user = await requireUser();
  const tree = await getTree();
  await assertPeople(tree.id, id);
  const about = String(text).replace(/\r\n/g, "\n").trim();
  if (about.length > ABOUT_MAX) return { error: `That’s a little long. Keep it under ${ABOUT_MAX} characters.` };
  const name = await nameOf(id);
  const outcome = await gateChange(user, tree.id, {
    kind: "updateAbout",
    personId: id,
    payload: { personId: id, about },
    summary: `${about ? "change" : "clear"} the “About” text of ${name}`,
    selfEdit: true,
  });
  revalidatePath("/", "layout");
  return { queued: outcome.queued };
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
