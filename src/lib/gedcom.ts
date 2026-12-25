/**
 * GEDCOM import and export.
 *
 * Reads GEDCOM 5.5.1 and 7.0 (the parts a family tree uses: INDI, FAM, NAME,
 * SEX, BIRT, DEAT, BURI, MARR, DIV, NOTE, CHIL, PEDI) into a neutral shape,
 * and writes the tree back out as GEDCOM 5.5.1, which every major program reads.
 */

export interface GedLine {
  level: number;
  xref?: string;
  tag: string;
  value: string;
  children: GedLine[];
}

export interface GedEvent {
  type: string; // birth, death, burial, marriage, divorce, residence, ...
  date: string | null;
  place: string | null;
}

export interface GedPerson {
  xref: string;
  givenName: string;
  surname: string;
  birthSurname: string | null;
  nickname: string | null;
  sex: "male" | "female" | "unknown";
  events: GedEvent[];
  /** Our own _ABOUT tag, so the text survives an export and import; other programs skip it. */
  about: string | null;
  notes: string | null;
}

export interface GedFamily {
  xref: string;
  partner1: string | null;
  partner2: string | null;
  children: { xref: string; relation: "biological" | "adopted" | "step" | "foster" }[];
  events: GedEvent[];
  divorced: boolean;
}

export interface GedFile {
  people: GedPerson[];
  families: GedFamily[];
  warnings: string[];
  version: string | null;
  sourceSystem: string | null;
}

const EVENT_TAGS: Record<string, string> = {
  BIRT: "birth",
  CHR: "christening",
  BAPM: "baptism",
  DEAT: "death",
  BURI: "burial",
  CREM: "cremation",
  RESI: "residence",
  OCCU: "occupation",
  EDUC: "education",
  EMIG: "emigration",
  IMMI: "immigration",
  NATU: "naturalization",
  MARR: "marriage",
  DIV: "divorce",
  ENGA: "engagement",
};
const TAG_FOR_EVENT: Record<string, string> = Object.fromEntries(Object.entries(EVENT_TAGS).map(([k, v]) => [v, k]));

/** Split GEDCOM text into a tree of lines, joining CONT/CONC continuation lines. */
export function parseLines(text: string): { roots: GedLine[]; warnings: string[] } {
  const warnings: string[] = [];
  const roots: GedLine[] = [];
  const stack: GedLine[] = [];
  const raw = text.replace(/^﻿/, "").split(/\r\n|\r|\n/);
  raw.forEach((line, i) => {
    const trimmed = line.replace(/^\s+/, "");
    if (!trimmed) return;
    const m = trimmed.match(/^(\d+)\s+(?:(@[^@]+@)\s+)?([A-Za-z0-9_]+)(?:\s(.*))?$/);
    if (!m) {
      warnings.push(`Line ${i + 1} could not be read and was skipped.`);
      return;
    }
    const level = Number(m[1]);
    const node: GedLine = { level, xref: m[2], tag: m[3].toUpperCase(), value: m[4] ?? "", children: [] };
    while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
    const parent = stack[stack.length - 1];
    if (node.tag === "CONT" || node.tag === "CONC") {
      if (parent) parent.value += (node.tag === "CONT" ? "\n" : "") + node.value;
      return;
    }
    if (level === 0) roots.push(node);
    else if (parent) parent.children.push(node);
    else warnings.push(`Line ${i + 1} has no parent record and was skipped.`);
    stack.push(node);
  });
  return { roots, warnings };
}

const child = (n: GedLine, tag: string) => n.children.find((c) => c.tag === tag);
const childValue = (n: GedLine, tag: string) => child(n, tag)?.value.trim() || null;

function readEvent(n: GedLine): GedEvent {
  return { type: EVENT_TAGS[n.tag], date: childValue(n, "DATE"), place: childValue(n, "PLAC") };
}

/** "John Michael /Smith/ Jr" -> given "John Michael", surname "Smith" */
function splitName(n: GedLine) {
  const given = childValue(n, "GIVN");
  const surn = childValue(n, "SURN");
  const m = n.value.match(/^([^/]*)\/([^/]*)\/?(.*)$/);
  const fromValue = m
    ? { given: (m[1] + " " + (m[3] ?? "")).trim().replace(/\s+/g, " "), surname: m[2].trim() }
    : { given: n.value.trim(), surname: "" };
  return { given: given ?? fromValue.given, surname: surn ?? fromValue.surname };
}

function readNote(n: GedLine, notesByXref: Map<string, string>): string | null {
  const parts: string[] = [];
  for (const c of n.children.filter((x) => x.tag === "NOTE")) {
    const ref = c.value.match(/^@[^@]+@$/);
    const text = ref ? notesByXref.get(c.value) : c.value;
    if (text) parts.push(text.trim());
  }
  return parts.length ? parts.join("\n\n") : null;
}

export function parseGedcom(text: string): GedFile {
  const { roots, warnings } = parseLines(text);
  const head = roots.find((r) => r.tag === "HEAD");
  const gedc = head && child(head, "GEDC");
  const version = gedc ? childValue(gedc, "VERS") : null;
  const sourceSystem = head ? childValue(head, "SOUR") : null;

  const notesByXref = new Map<string, string>();
  for (const r of roots) if (r.tag === "NOTE" && r.xref) notesByXref.set(r.xref, r.value);

  const people: GedPerson[] = [];
  const families: GedFamily[] = [];

  for (const r of roots) {
    if (r.tag === "INDI") {
      if (!r.xref) {
        warnings.push("A person record without an ID was skipped.");
        continue;
      }
      const names = r.children.filter((c) => c.tag === "NAME");
      let givenName = "";
      let surname = "";
      let birthSurname: string | null = null;
      let nickname: string | null = null;
      names.forEach((nm, i) => {
        const { given, surname: s } = splitName(nm);
        const type = childValue(nm, "TYPE")?.toLowerCase();
        const nick = childValue(nm, "NICK");
        if (nick && !nickname) nickname = nick;
        if (i === 0) {
          givenName = given;
          surname = s;
        } else if (type === "birth" || type === "maiden") {
          if (s && s !== surname) birthSurname = s;
        } else if (type === "married" && s && s !== surname) {
          // Primary name was the birth name; show the married surname and keep the birth one.
          birthSurname = surname;
          surname = s;
        }
      });
      const sexValue = childValue(r, "SEX")?.toUpperCase();
      const events = r.children.filter((c) => EVENT_TAGS[c.tag]).map(readEvent);
      people.push({
        xref: r.xref,
        givenName,
        surname,
        birthSurname,
        nickname,
        sex: sexValue === "M" ? "male" : sexValue === "F" ? "female" : "unknown",
        events,
        about: childValue(r, "_ABOUT"),
        notes: readNote(r, notesByXref),
      });
      if (!names.length) warnings.push(`Person ${r.xref} has no name.`);
    } else if (r.tag === "FAM") {
      if (!r.xref) {
        warnings.push("A family record without an ID was skipped.");
        continue;
      }
      const children = r.children
        .filter((c) => c.tag === "CHIL")
        .map((c) => {
          const pedi = (childValue(c, "PEDI") ?? childValue(c, "_FREL") ?? "").toLowerCase();
          const relation =
            pedi === "adopted" ? "adopted" : pedi === "foster" ? "foster" : pedi === "step" ? "step" : "biological";
          return { xref: c.value.trim(), relation } as GedFamily["children"][number];
        });
      const events = r.children.filter((c) => EVENT_TAGS[c.tag]).map(readEvent);
      families.push({
        xref: r.xref,
        partner1: childValue(r, "HUSB"),
        partner2: childValue(r, "WIFE"),
        children,
        events,
        divorced: r.children.some((c) => c.tag === "DIV"),
      });
    }
  }

  // GEDCOM also records parentage on the person (FAMC + PEDI); apply it to the family's child entry.
  for (const r of roots) {
    if (r.tag !== "INDI" || !r.xref) continue;
    for (const famc of r.children.filter((c) => c.tag === "FAMC")) {
      const pedi = childValue(famc, "PEDI")?.toLowerCase();
      const fam = families.find((f) => f.xref === famc.value.trim());
      if (!fam) continue;
      let entry = fam.children.find((c) => c.xref === r.xref);
      if (!entry) {
        entry = { xref: r.xref, relation: "biological" };
        fam.children.push(entry);
      }
      if (pedi === "adopted" || pedi === "foster") entry.relation = pedi;
    }
  }

  const ids = new Set(people.map((p) => p.xref));
  for (const f of families) {
    for (const key of ["partner1", "partner2"] as const) {
      if (f[key] && !ids.has(f[key]!)) {
        warnings.push(`Family ${f.xref} points to a missing person ${f[key]}; that link was dropped.`);
        f[key] = null;
      }
    }
    const before = f.children.length;
    f.children = f.children.filter((c) => ids.has(c.xref));
    if (f.children.length < before) warnings.push(`Family ${f.xref} lists children that are missing from the file.`);
  }

  return { people, families, warnings, version, sourceSystem };
}

// ---------- Export ----------

export interface ExportPerson {
  id: string;
  givenName: string;
  surname: string;
  birthSurname: string | null;
  nickname: string | null;
  sex: "male" | "female" | "unknown";
  /** Our own _ABOUT tag, so the text survives an export and import; other programs skip it. */
  about: string | null;
  notes: string | null;
  events: GedEvent[];
}

export interface ExportFamily {
  id: string;
  partner1Id: string | null;
  partner2Id: string | null;
  type: "married" | "partners" | "divorced" | "unknown";
  children: { id: string; relation: "biological" | "adopted" | "step" | "foster" }[];
  events: GedEvent[];
}

function wrapText(level: number, tag: string, text: string): string[] {
  const out: string[] = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((ln, i) => {
    const chunks = ln.match(/.{1,200}/g) ?? [""];
    chunks.forEach((chunk, j) => {
      if (i === 0 && j === 0) out.push(`${level} ${tag} ${chunk}`.trimEnd());
      else out.push(`${level + 1} ${j === 0 ? "CONT" : "CONC"} ${chunk}`.trimEnd());
    });
  });
  return out;
}

function eventLines(level: number, e: GedEvent): string[] {
  const tag = TAG_FOR_EVENT[e.type];
  if (!tag) {
    const out = [`${level} EVEN`, `${level + 1} TYPE ${e.type}`];
    if (e.date) out.push(`${level + 1} DATE ${e.date}`);
    if (e.place) out.push(`${level + 1} PLAC ${e.place}`);
    return out;
  }
  const out = [e.date || e.place ? `${level} ${tag}` : `${level} ${tag} Y`];
  if (e.date) out.push(`${level + 1} DATE ${e.date}`);
  if (e.place) out.push(`${level + 1} PLAC ${e.place}`);
  return out;
}

export function writeGedcom(people: ExportPerson[], families: ExportFamily[], opts: { treeName: string; now?: Date }): string {
  const pid = new Map(people.map((p, i) => [p.id, `@I${i + 1}@`]));
  const fid = new Map(families.map((f, i) => [f.id, `@F${i + 1}@`]));
  const now = opts.now ?? new Date();
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  const lines: string[] = [
    "0 HEAD",
    "1 SOUR FAMILY_TREE_APP",
    "2 NAME Heritage",
    `1 DATE ${now.getUTCDate()} ${months[now.getUTCMonth()]} ${now.getUTCFullYear()}`,
    "1 GEDC",
    "2 VERS 5.5.1",
    "2 FORM LINEAGE-LINKED",
    "1 CHAR UTF-8",
    ...wrapText(1, "NOTE", `Exported from ${opts.treeName}`),
  ];

  for (const p of people) {
    lines.push(`0 ${pid.get(p.id)} INDI`);
    lines.push(`1 NAME ${[p.givenName, `/${p.surname}/`].filter(Boolean).join(" ")}`);
    if (p.givenName) lines.push(`2 GIVN ${p.givenName}`);
    if (p.surname) lines.push(`2 SURN ${p.surname}`);
    if (p.nickname) lines.push(`2 NICK ${p.nickname}`);
    if (p.birthSurname && p.birthSurname !== p.surname) {
      lines.push(`1 NAME ${[p.givenName, `/${p.birthSurname}/`].filter(Boolean).join(" ")}`);
      lines.push("2 TYPE birth");
    }
    lines.push(`1 SEX ${p.sex === "male" ? "M" : p.sex === "female" ? "F" : "U"}`);
    for (const e of p.events) lines.push(...eventLines(1, e));
    for (const f of families) {
      const c = f.children.find((c) => c.id === p.id);
      if (c) {
        lines.push(`1 FAMC ${fid.get(f.id)}`);
        if (c.relation === "adopted" || c.relation === "foster") lines.push(`2 PEDI ${c.relation}`);
      }
      if (f.partner1Id === p.id || f.partner2Id === p.id) lines.push(`1 FAMS ${fid.get(f.id)}`);
    }
    if (p.about) lines.push(...wrapText(1, "_ABOUT", p.about));
    if (p.notes) lines.push(...wrapText(1, "NOTE", p.notes));
  }

  for (const f of families) {
    lines.push(`0 ${fid.get(f.id)} FAM`);
    if (f.partner1Id && pid.has(f.partner1Id)) lines.push(`1 HUSB ${pid.get(f.partner1Id)}`);
    if (f.partner2Id && pid.has(f.partner2Id)) lines.push(`1 WIFE ${pid.get(f.partner2Id)}`);
    for (const c of f.children) if (pid.has(c.id)) lines.push(`1 CHIL ${pid.get(c.id)}`);
    for (const e of f.events) lines.push(...eventLines(1, e));
    if (f.type === "divorced" && !f.events.some((e) => e.type === "divorce")) lines.push("1 DIV Y");
  }
  lines.push("0 TRLR");
  return lines.join("\n") + "\n";
}
