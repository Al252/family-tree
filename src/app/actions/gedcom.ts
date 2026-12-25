"use server";

import { gunzipSync } from "node:zlib";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db, schema } from "@/db";
import { parseFuzzyDate, yearOf } from "@/lib/dates";
import { parseGedcom, type GedFile, type GedPerson } from "@/lib/gedcom";
import { requireUser } from "@/server/auth";
import { importAllowed } from "@/server/governance";
import { getTree } from "@/server/tree";

const { people, events, families, familyChildren } = schema;
const MAX_BYTES = 50 * 1024 * 1024;

export interface ImportPreview {
  ok: boolean;
  error?: string;
  fileName?: string;
  version?: string | null;
  sourceSystem?: string | null;
  people?: number;
  families?: number;
  events?: number;
  warnings?: string[];
  duplicates?: { name: string; year: number | null }[];
  imported?: { people: number; families: number; merged: number };
}

async function readFile(fd: FormData): Promise<{ ged: GedFile; name: string } | { error: string }> {
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a .ged file to import." };
  let text: string;
  if (fd.get("gzip") === "1") {
    // The browser gzips the file so large trees fit under the hosting upload limit.
    const raw = gunzipSync(Buffer.from(await file.arrayBuffer()), { maxOutputLength: MAX_BYTES });
    text = raw.toString("utf8");
  } else {
    if (file.size > MAX_BYTES) return { error: "That file is larger than 50 MB." };
    text = await file.text();
  }
  if (!/^﻿?\s*0\s+HEAD/m.test(text.slice(0, 2000))) return { error: "That does not look like a GEDCOM file (it should start with 0 HEAD)." };
  return { ged: parseGedcom(text), name: file.name };
}

const key = (given: string, surname: string, year: number | null) =>
  `${given.trim().toLowerCase()}|${surname.trim().toLowerCase()}|${year ?? ""}`;

const birthYear = (p: GedPerson) => yearOf(p.events.find((e) => e.type === "birth")?.date);

async function existingKeys(treeId: string) {
  const rows = await db
    .select({ id: people.id, givenName: people.givenName, surname: people.surname, birth: events.dateText })
    .from(people)
    .leftJoin(events, eq(events.personId, people.id))
    .where(eq(people.treeId, treeId));
  const map = new Map<string, string>();
  // A person with a birth event must match on year; one without matches on name alone.
  const withBirth = new Set(rows.filter((r) => r.birth).map((r) => r.id));
  for (const r of rows) {
    if (withBirth.has(r.id) && !r.birth) continue;
    map.set(key(r.givenName, r.surname, yearOf(r.birth)), r.id);
  }
  return map;
}

export async function previewGedcom(_prev: ImportPreview | null, fd: FormData): Promise<ImportPreview> {
  const user = await requireUser();
  if (!(await importAllowed(user, (await getTree()).id))) return { ok: false, error: "Family heads look after this tree, so only an owner can import." };
  const read = await readFile(fd);
  if ("error" in read) return { ok: false, error: read.error };
  const { ged, name } = read;
  const tree = await getTree();
  const existing = await existingKeys(tree.id);
  const duplicates = ged.people
    .filter((p) => existing.has(key(p.givenName, p.surname, birthYear(p))))
    .map((p) => ({ name: `${p.givenName} ${p.surname}`.trim(), year: birthYear(p) }));
  return {
    ok: true,
    fileName: name,
    version: ged.version,
    sourceSystem: ged.sourceSystem,
    people: ged.people.length,
    families: ged.families.length,
    events: ged.people.reduce((s, p) => s + p.events.length, 0) + ged.families.reduce((s, f) => s + f.events.length, 0),
    warnings: ged.warnings.slice(0, 50),
    duplicates: duplicates.slice(0, 100),
  };
}

export async function importGedcom(_prev: ImportPreview | null, fd: FormData): Promise<ImportPreview> {
  const user = await requireUser();
  if (!(await importAllowed(user, (await getTree()).id))) return { ok: false, error: "Family heads look after this tree, so only an owner can import." };
  const read = await readFile(fd);
  if ("error" in read) return { ok: false, error: read.error };
  const { ged } = read;
  const mergeDuplicates = fd.get("merge") === "on";
  const tree = await getTree();
  const existing = mergeDuplicates ? await existingKeys(tree.id) : new Map<string, string>();

  let merged = 0;
  await db.transaction(async (tx) => {
    const idFor = new Map<string, string>();
    const newPeople: GedPerson[] = [];
    for (const p of ged.people) {
      const match = existing.get(key(p.givenName, p.surname, birthYear(p)));
      if (match) {
        idFor.set(p.xref, match);
        merged++;
      } else newPeople.push(p);
    }

    for (let i = 0; i < newPeople.length; i += 500) {
      const chunk = newPeople.slice(i, i + 500);
      const rows = await tx
        .insert(people)
        .values(
          chunk.map((p) => ({
            treeId: tree.id,
            givenName: p.givenName,
            surname: p.surname,
            birthSurname: p.birthSurname,
            nickname: p.nickname,
            sex: p.sex,
            about: p.about,
            notes: p.notes,
            gedcomId: p.xref,
          })),
        )
        .returning({ id: people.id });
      chunk.forEach((p, j) => idFor.set(p.xref, rows[j].id));
    }

    const evRows: (typeof events.$inferInsert)[] = [];
    const toEvent = (e: { type: string; date: string | null; place: string | null }) => {
      const parsed = parseFuzzyDate(e.date);
      return {
        treeId: tree.id,
        type: e.type,
        dateText: e.date,
        place: e.place,
        dateStart: parsed?.start ?? null,
        dateEnd: parsed?.end ?? null,
        dateQualifier: parsed?.qualifier ?? null,
      };
    };
    for (const p of newPeople) for (const e of p.events) evRows.push({ ...toEvent(e), personId: idFor.get(p.xref)! });

    for (const f of ged.families) {
      const p1 = f.partner1 ? idFor.get(f.partner1) ?? null : null;
      const p2 = f.partner2 ? idFor.get(f.partner2) ?? null : null;
      const [fam] = await tx
        .insert(families)
        .values({
          treeId: tree.id,
          partner1Id: p1,
          partner2Id: p2,
          type: f.divorced ? "divorced" : f.events.some((e) => e.type === "marriage") ? "married" : "unknown",
          gedcomId: f.xref,
        })
        .returning({ id: families.id });
      const kids = f.children.filter((c) => idFor.has(c.xref));
      if (kids.length) {
        await tx
          .insert(familyChildren)
          .values(kids.map((c, i) => ({ familyId: fam.id, childId: idFor.get(c.xref)!, relation: c.relation, birthOrder: i })))
          .onConflictDoNothing();
      }
      for (const e of f.events) evRows.push({ ...toEvent(e), familyId: fam.id });
    }

    for (let i = 0; i < evRows.length; i += 1000) await tx.insert(events).values(evRows.slice(i, i + 1000));
  });

  revalidatePath("/", "layout");
  return {
    ok: true,
    imported: { people: ged.people.length - merged, families: ged.families.length, merged },
    warnings: ged.warnings.slice(0, 50),
  };
}
