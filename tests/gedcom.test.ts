import { describe, expect, it } from "vitest";
import { parseGedcom, writeGedcom } from "@/lib/gedcom";

const SAMPLE = `0 HEAD
1 SOUR Ancestry.com
1 GEDC
2 VERS 5.5.1
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Walter /Hart/
1 SEX M
1 BIRT
2 DATE 4 JUN 1921
2 PLAC York, England
1 DEAT
2 DATE 1998
1 FAMS @F1@
0 @I2@ INDI
1 NAME Margaret /Hart/
1 NAME Margaret /Lowe/
2 TYPE birth
1 SEX F
1 NOTE Loved the
2 CONC  garden.
2 CONT Grew roses.
1 FAMS @F1@
0 @I3@ INDI
1 NAME Thomas /Hart/
1 SEX M
1 BIRT
2 DATE ABT 1950
1 FAMC @F1@
0 @I4@ INDI
1 NAME Anne /Hart/
1 SEX F
1 FAMC @F1@
2 PEDI adopted
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 CHIL @I4@
1 CHIL @I99@
1 MARR
2 DATE 1948
0 TRLR
`;

describe("parseGedcom", () => {
  const ged = parseGedcom(SAMPLE);

  it("reads people with names, sex and events", () => {
    expect(ged.people).toHaveLength(4);
    const walter = ged.people.find((p) => p.xref === "@I1@")!;
    expect(walter).toMatchObject({ givenName: "Walter", surname: "Hart", sex: "male" });
    expect(walter.events).toEqual([
      { type: "birth", date: "4 JUN 1921", place: "York, England" },
      { type: "death", date: "1998", place: null },
    ]);
  });

  it("keeps birth surname and joins continuation lines", () => {
    const m = ged.people.find((p) => p.xref === "@I2@")!;
    expect(m.birthSurname).toBe("Lowe");
    expect(m.notes).toBe("Loved the garden.\nGrew roses.");
  });

  it("reads families, adoption and drops dangling links with a warning", () => {
    expect(ged.families).toHaveLength(1);
    const f = ged.families[0];
    expect(f.partner1).toBe("@I1@");
    expect(f.children).toEqual([
      { xref: "@I3@", relation: "biological" },
      { xref: "@I4@", relation: "adopted" },
    ]);
    expect(f.events[0]).toEqual({ type: "marriage", date: "1948", place: null });
    expect(ged.warnings.some((w) => w.includes("missing"))).toBe(true);
    expect(ged.version).toBe("5.5.1");
    expect(ged.sourceSystem).toBe("Ancestry.com");
  });
});

describe("writeGedcom", () => {
  it("round-trips through the parser", () => {
    const text = writeGedcom(
      [
        { id: "a", givenName: "Walter", surname: "Hart", birthSurname: null, nickname: "Wally", sex: "male", about: "Baker.\n\nSang in the choir.", notes: "Line one\nLine two", events: [{ type: "birth", date: "4 JUN 1921", place: "York" }] },
        { id: "b", givenName: "Margaret", surname: "Hart", birthSurname: "Lowe", nickname: null, sex: "female", about: null, notes: null, events: [] },
        { id: "c", givenName: "Anne", surname: "Hart", birthSurname: null, nickname: null, sex: "female", about: null, notes: null, events: [] },
      ],
      [{ id: "f", partner1Id: "a", partner2Id: "b", type: "married", children: [{ id: "c", relation: "adopted" }], events: [{ type: "marriage", date: "1948", place: null }] }],
      { treeName: "Hart family", now: new Date("2026-12-16") },
    );
    const back = parseGedcom(text);
    expect(back.warnings).toEqual([]);
    expect(back.people.map((p) => `${p.givenName} ${p.surname}`)).toEqual(["Walter Hart", "Margaret Hart", "Anne Hart"]);
    expect(back.people[0].nickname).toBe("Wally");
    expect(back.people[0].notes).toBe("Line one\nLine two");
    expect(back.people[0].about).toBe("Baker.\n\nSang in the choir.");
    expect(back.people[1].birthSurname).toBe("Lowe");
    expect(back.families[0].children).toEqual([{ xref: "@I3@", relation: "adopted" }]);
    expect(back.families[0].events).toEqual([{ type: "marriage", date: "1948", place: null }]);
  });
});
