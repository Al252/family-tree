import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ExportFamily, ExportPerson } from "@/lib/gedcom";

const { people, families, familyChildren, events, media, mediaPeople, trees } = schema;

export async function loadExport(treeId: string) {
  const [tree] = await db.select().from(trees).where(eq(trees.id, treeId));
  const [ppl, fams, kids, evts] = await Promise.all([
    db.select().from(people).where(eq(people.treeId, treeId)),
    db.select().from(families).where(eq(families.treeId, treeId)),
    db
      .select({ familyId: familyChildren.familyId, childId: familyChildren.childId, relation: familyChildren.relation, birthOrder: familyChildren.birthOrder })
      .from(familyChildren)
      .innerJoin(families, eq(families.id, familyChildren.familyId))
      .where(eq(families.treeId, treeId)),
    db.select().from(events).where(eq(events.treeId, treeId)),
  ]);
  const ev = (e: (typeof evts)[number]) => ({ type: e.type, date: e.dateText, place: e.place });
  const exportPeople: ExportPerson[] = ppl.map((p) => ({
    id: p.id,
    givenName: p.givenName,
    surname: p.surname,
    birthSurname: p.birthSurname,
    nickname: p.nickname,
    sex: p.sex,
    about: p.about,
    notes: p.notes,
    events: evts.filter((e) => e.personId === p.id).map(ev),
  }));
  const exportFamilies: ExportFamily[] = fams.map((f) => ({
    id: f.id,
    partner1Id: f.partner1Id,
    partner2Id: f.partner2Id,
    type: f.type,
    children: kids
      .filter((k) => k.familyId === f.id)
      .sort((a, b) => (a.birthOrder ?? 999) - (b.birthOrder ?? 999))
      .map((k) => ({ id: k.childId, relation: k.relation })),
    events: evts.filter((e) => e.familyId === f.id).map(ev),
  }));
  return { tree, raw: { people: ppl, families: fams, familyChildren: kids, events: evts }, exportPeople, exportFamilies };
}

export async function loadMediaIndex(treeId: string) {
  const rows = await db.select().from(media).where(eq(media.treeId, treeId));
  const tags = await db.select().from(mediaPeople).innerJoin(media, eq(media.id, mediaPeople.mediaId)).where(eq(media.treeId, treeId));
  return { media: rows, mediaPeople: tags.map((t) => t.media_people) };
}
