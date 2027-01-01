import "server-only";
import { and, eq, or, sql } from "drizzle-orm";
import { db, schema } from "@/db";

const { events, families, familyChildren } = schema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

export type Relation = "parent" | "child" | "partner" | "sibling";
export const RELATIONS: Relation[] = ["parent", "child", "partner", "sibling"];

async function parentFamilies(ex: Exec, childId: string) {
  return ex
    .select({ id: families.id, partner1Id: families.partner1Id, partner2Id: families.partner2Id })
    .from(familyChildren)
    .innerJoin(families, eq(families.id, familyChildren.familyId))
    .where(eq(familyChildren.childId, childId));
}

async function partnerFamilies(ex: Exec, personId: string) {
  return ex
    .select()
    .from(families)
    .where(or(eq(families.partner1Id, personId), eq(families.partner2Id, personId)));
}

async function addChild(ex: Exec, familyId: string, childId: string) {
  await ex
    .insert(familyChildren)
    .values({ familyId, childId })
    .onConflictDoNothing();
}

/** Make `parentId` a parent of `childId`. */
export async function linkParent(ex: Exec, treeId: string, childId: string, parentId: string) {
  if (childId === parentId) throw new Error("A person cannot be their own parent.");
  const fams = await parentFamilies(ex, childId);
  if (fams.some((f) => f.partner1Id === parentId || f.partner2Id === parentId)) return;
  const open = fams.find((f) => !f.partner1Id || !f.partner2Id);
  if (open) {
    await ex
      .update(families)
      .set(open.partner1Id ? { partner2Id: parentId, updatedAt: new Date() } : { partner1Id: parentId, updatedAt: new Date() })
      .where(eq(families.id, open.id));
    return;
  }
  // If the parent already has a family with no second partner, the child joins it.
  const single = (await partnerFamilies(ex, parentId)).find((f) => !f.partner1Id || !f.partner2Id);
  if (single && fams.length === 0) {
    await addChild(ex, single.id, childId);
    return;
  }
  const [fam] = await ex.insert(families).values({ treeId, partner1Id: parentId }).returning();
  await addChild(ex, fam.id, childId);
}

/** Make `childId` a child of `parentId`, optionally inside a specific family (to pick the other parent). */
export async function linkChild(ex: Exec, treeId: string, parentId: string, childId: string, familyId?: string | null) {
  if (childId === parentId) throw new Error("A person cannot be their own child.");
  const fams = await partnerFamilies(ex, parentId);
  const chosen = familyId ? fams.find((f) => f.id === familyId) : fams[0];
  if (chosen) {
    await addChild(ex, chosen.id, childId);
    return;
  }
  const [fam] = await ex.insert(families).values({ treeId, partner1Id: parentId }).returning();
  await addChild(ex, fam.id, childId);
}

/** Make `a` and `b` partners. Fills a single-parent family of `a` if there is one, so children are shared. */
export async function linkPartner(ex: Exec, treeId: string, a: string, b: string) {
  if (a === b) throw new Error("A person cannot be their own partner.");
  const fams = await partnerFamilies(ex, a);
  if (fams.some((f) => f.partner1Id === b || f.partner2Id === b)) return;
  const single = fams.find((f) => !f.partner1Id || !f.partner2Id);
  if (single) {
    await ex
      .update(families)
      .set(single.partner1Id ? { partner2Id: b, updatedAt: new Date() } : { partner1Id: b, updatedAt: new Date() })
      .where(eq(families.id, single.id));
    return;
  }
  await ex.insert(families).values({ treeId, partner1Id: a, partner2Id: b, type: "married" });
}

/**
 * Make `a` and `b` siblings by giving them the same parents: those of `a`, else those of `b`, else an unknown-parents
 * family. Anyone already their sibling in an unknown-parents family comes along, so nobody ends up in two.
 */
export async function linkSibling(ex: Exec, treeId: string, a: string, b: string) {
  if (a === b) throw new Error("A person cannot be their own sibling.");
  const theirs = [...(await parentFamilies(ex, a)), ...(await parentFamilies(ex, b))];
  const unknown = theirs.filter((f) => !f.partner1Id && !f.partner2Id);
  const fam = theirs.find((f) => f.partner1Id || f.partner2Id) ?? unknown[0] ?? (await ex.insert(families).values({ treeId }).returning())[0];
  await addChild(ex, fam.id, a);
  await addChild(ex, fam.id, b);
  for (const f of unknown) {
    if (f.id === fam.id) continue;
    const together = await ex.select({ childId: familyChildren.childId }).from(familyChildren).where(eq(familyChildren.familyId, f.id));
    for (const c of together) await addChild(ex, fam.id, c.childId);
    await ex.update(events).set({ familyId: fam.id }).where(eq(events.familyId, f.id));
    await ex.delete(families).where(eq(families.id, f.id));
  }
}

export async function link(ex: Exec, treeId: string, relation: Relation, of: string, personId: string, familyId?: string | null) {
  switch (relation) {
    case "parent":
      return linkParent(ex, treeId, of, personId);
    case "child":
      return linkChild(ex, treeId, of, personId, familyId);
    case "partner":
      return linkPartner(ex, treeId, of, personId);
    case "sibling":
      return linkSibling(ex, treeId, of, personId);
  }
}

/** Remove empty families left behind after unlinking (no partners, fewer than two children). */
export async function pruneFamilies(ex: Exec, treeId: string) {
  await ex.execute(sql`
    delete from families f
    where f.tree_id = ${treeId}
      and (
        (f.partner1_id is null and f.partner2_id is null and (select count(*) from family_children c where c.family_id = f.id) < 2)
        or ((f.partner1_id is null) <> (f.partner2_id is null) and not exists (select 1 from family_children c where c.family_id = f.id)
            and not exists (select 1 from events e where e.family_id = f.id))
      )`);
}

export async function unlinkChild(ex: Exec, familyId: string, childId: string) {
  await ex.delete(familyChildren).where(and(eq(familyChildren.familyId, familyId), eq(familyChildren.childId, childId)));
}

export async function unlinkPartner(ex: Exec, familyId: string, personId: string) {
  await ex.update(families).set({ partner1Id: null }).where(and(eq(families.id, familyId), eq(families.partner1Id, personId)));
  await ex.update(families).set({ partner2Id: null }).where(and(eq(families.id, familyId), eq(families.partner2Id, personId)));
}

