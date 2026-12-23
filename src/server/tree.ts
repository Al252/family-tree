import "server-only";
import { cache } from "react";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, schema } from "@/db";
import { requirePageUser } from "@/server/auth";
import { inferLiving, lifeSpanLabel, yearOf } from "@/lib/dates";
import type { TreeFamily, TreePerson } from "@/lib/tree-layout";

const { trees, people, families, familyChildren, events, media, mediaPeople } = schema;

/**
 * The family the signed-in member is looking at. Each family is its own private tree.
 * Every read of family data starts here, so this is also where pages check the visitor is a
 * current member of it (the proxy only checks the cookie's signature), and every query is then
 * scoped to this tree's id.
 */
export const getTree = cache(async () => {
  const user = await requirePageUser();
  const [tree] = await db.select().from(trees).where(eq(trees.id, user.treeId));
  if (!tree) redirect("/join");
  return tree;
});

export function displayName(p: { givenName: string; surname: string; nickname?: string | null }) {
  const name = [p.givenName, p.surname].filter(Boolean).join(" ").trim();
  return name || p.nickname || "Unnamed person";
}

export function mediaUrl(id: string, size: "thumb" | "full" = "thumb") {
  return `/media/${id}${size === "thumb" ? "?size=thumb" : ""}`;
}

/** Birth and death events for a set of people, keyed by person id. */
async function vitalEvents(treeId: string) {
  const rows = await db
    .select({ personId: events.personId, type: events.type, dateText: events.dateText, place: events.place })
    .from(events)
    .where(sql`${events.treeId} = ${treeId} and ${events.type} in ('birth', 'death') and ${events.personId} is not null`);
  const map = new Map<string, { birth?: typeof rows[number]; death?: typeof rows[number] }>();
  for (const r of rows) {
    const entry = map.get(r.personId!) ?? {};
    if (r.type === "birth" && !entry.birth) entry.birth = r;
    if (r.type === "death" && !entry.death) entry.death = r;
    map.set(r.personId!, entry);
  }
  return map;
}

export interface GraphData {
  people: (TreePerson & { birthPlace: string | null; birthText: string | null; birthYear: number | null; deathYear: number | null })[];
  families: TreeFamily[];
}

/** Everything the tree view needs, in one round of queries. Fine for trees up to a few thousand people. */
export const loadGraph = cache(async (treeId: string): Promise<GraphData> => {
  const [ppl, fams, kids, vitals] = await Promise.all([
    db.select().from(people).where(eq(people.treeId, treeId)),
    db.select().from(families).where(eq(families.treeId, treeId)),
    db
      .select({ familyId: familyChildren.familyId, childId: familyChildren.childId, birthOrder: familyChildren.birthOrder })
      .from(familyChildren)
      .innerJoin(families, eq(families.id, familyChildren.familyId))
      .where(eq(families.treeId, treeId)),
    vitalEvents(treeId),
  ]);

  const birthYearSort = (id: string) => vitals.get(id)?.birth?.dateText ?? "";
  const childrenByFamily = new Map<string, { id: string; order: number | null }[]>();
  for (const k of kids) {
    const list = childrenByFamily.get(k.familyId) ?? [];
    list.push({ id: k.childId, order: k.birthOrder });
    childrenByFamily.set(k.familyId, list);
  }

  return {
    people: ppl.map((p) => {
      const v = vitals.get(p.id);
      const living = inferLiving(p.isLiving, !!v?.death, v?.birth?.dateText);
      return {
        id: p.id,
        name: displayName(p),
        label: lifeSpanLabel(v?.birth?.dateText, v?.death?.dateText, living),
        sex: p.sex,
        isLiving: living,
        photoUrl: p.profileMediaId ? mediaUrl(p.profileMediaId) : null,
        birthPlace: v?.birth?.place ?? null,
        birthText: v?.birth?.dateText ?? null,
        birthYear: yearOf(v?.birth?.dateText),
        deathYear: yearOf(v?.death?.dateText),
      };
    }),
    families: fams.map((f) => ({
      id: f.id,
      partner1Id: f.partner1Id,
      partner2Id: f.partner2Id,
      childIds: (childrenByFamily.get(f.id) ?? [])
        .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || birthYearSort(a.id).localeCompare(birthYearSort(b.id)))
        .map((c) => c.id),
    })),
  };
});

export async function getPersonDetail(id: string) {
  const tree = await getTree();
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [person] = await db.select().from(people).where(and(eq(people.id, id), eq(people.treeId, tree.id)));
  if (!person) return null;
  const [evts, photos] = await Promise.all([
    db.select().from(events).where(eq(events.personId, id)).orderBy(asc(events.dateStart), asc(events.createdAt)),
    db
      .select({ id: media.id, caption: media.caption, mimeType: media.mimeType, fileName: media.fileName, createdAt: media.createdAt })
      .from(media)
      .innerJoin(mediaPeople, eq(mediaPeople.mediaId, media.id))
      .where(eq(mediaPeople.personId, id))
      .orderBy(asc(media.createdAt)),
  ]);
  return { person, events: evts, photos };
}

export async function searchPeople(treeId: string, q: string, limit = 50) {
  const term = q.trim();
  const nameExpr = sql<string>`coalesce(${people.givenName}, '') || ' ' || coalesce(${people.surname}, '') || ' ' || coalesce(${people.birthSurname}, '') || ' ' || coalesce(${people.nickname}, '')`;
  const rows = term
    ? await db
        .select({ id: people.id })
        .from(people)
        .where(sql`${people.treeId} = ${treeId} and (${nameExpr} ilike ${"%" + term + "%"} or similarity(${nameExpr}, ${term}) > 0.25 or word_similarity(${term}, ${nameExpr}) > 0.5)`)
        .orderBy(sql`greatest(similarity(${nameExpr}, ${term}), word_similarity(${term}, ${nameExpr})) desc`, asc(people.surname), asc(people.givenName))
        .limit(limit)
    : await db.select({ id: people.id }).from(people).where(eq(people.treeId, treeId)).orderBy(asc(people.surname), asc(people.givenName)).limit(500);
  return rows.map((r) => r.id);
}

export async function countPeople(treeId: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(people).where(eq(people.treeId, treeId));
  return r.n;
}

export async function listMedia(treeId: string) {
  const rows = await db.select().from(media).where(eq(media.treeId, treeId)).orderBy(sql`${media.createdAt} desc`);
  const tags = rows.length
    ? await db
        .select({ mediaId: mediaPeople.mediaId, personId: people.id, givenName: people.givenName, surname: people.surname })
        .from(mediaPeople)
        .innerJoin(people, eq(people.id, mediaPeople.personId))
        .where(inArray(mediaPeople.mediaId, rows.map((r) => r.id)))
    : [];
  return rows.map((m) => ({
    ...m,
    people: tags.filter((t) => t.mediaId === m.id).map((t) => ({ id: t.personId, name: displayName(t) })),
  }));
}
