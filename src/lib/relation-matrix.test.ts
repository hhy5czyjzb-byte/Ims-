import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanTitle,
  clauseOf,
  isChapterNumber,
  isMark,
  matchDocument,
  matrixLayout,
  parentClause,
  parseRelationMatrix,
  parseRelationMatrixSettings,
  pastedRows,
} from "./relation-matrix";

// Verzonnen voorbeeld met dezelfde opbouw als een relatietabel uit een handboek.
const rows = [
  ["NORM-X (test)", null, "Niet van toepassing", "Ja", "Losse lijst", "Algemeen", "Werkinstructie A", "Leeg document", "Procedures", "Formulier B"],
  [null, null, null, null, null, "1.1", "1.1.1", "1.1.2", "2.3", "2.3.4"],
  [2, "Hoofdstuk 2 – Eisen aan de aannemer"],
  ["2.1", "Managementsysteem"],
  ["2.1.1", "Algemene eisen", "x"],
  ["2.1.2", "Handboek", null, null, null, null, "x", null, null, "X"],
  ["2.4", "Inkoop", null, null, "x"],
  ["2.1.1", "Leveranciersbeoordeling", null, null, null, null, null, null, null, "x"],
  ["2.4.2", "Inkoopgegevens", null, null, null, null, null, null, null, "✓"],
  ["5.1", "3.1. Productbladen", null, null, null, null, "x"],
  [null, "losse tekst"],
];

test("parseRelationMatrix: alle kolommen, hoofdstukken, n.v.t. en dubbele paragraaf", () => {
  const r = parseRelationMatrix(rows);
  assert.ok(!("error" in r));
  assert.equal(r.normHint, "NORM-X (test)");
  assert.deepEqual(
    r.requirements.map((q) => `${q.clause} ${q.title}`),
    [
      "2 Eisen aan de aannemer",
      "2.1 Managementsysteem",
      "2.1.1 Algemene eisen",
      "2.1.2 Handboek",
      "2.4 Inkoop",
      "2.4.1 Leveranciersbeoordeling",
      "2.4.2 Inkoopgegevens",
      "5.1 Productbladen",
    ],
  );
  assert.match(r.warnings[0], /2\.1\.1.*dubbel.*2\.4\.1/);
  assert.deepEqual(r.columns, [
    { kind: "document", number: null, title: "Losse lijst" },
    { kind: "chapter", number: "1.1", title: "Algemeen" },
    { kind: "document", number: "1.1.1", title: "Werkinstructie A" },
    { kind: "document", number: "1.1.2", title: "Leeg document" },
    { kind: "chapter", number: "2.3", title: "Procedures" },
    { kind: "document", number: "2.3.4", title: "Formulier B" },
  ]);
  assert.equal(r.hasNaColumn, true);
  assert.deepEqual(r.notApplicable, [2]);
  assert.deepEqual(r.links, [
    [4, 0],
    [3, 2],
    [7, 2],
    [3, 5],
    [5, 5],
    [6, 5],
  ]);
});

test("parseRelationMatrix: zonder nummerregel, geplakt en foutmeldingen", () => {
  const r = parseRelationMatrix(pastedRows("Eis\tTitel\tDoc A\tDoc B\n4.1\tContext\tx\t\n4.2\tBelanghebbenden\t\tx"));
  assert.ok(!("error" in r));
  assert.deepEqual(r.columns, [
    { kind: "document", number: null, title: "Doc A" },
    { kind: "document", number: null, title: "Doc B" },
  ]);
  assert.equal(r.links.length, 2);
  assert.equal(r.hasNaColumn, false);
  assert.ok("error" in parseRelationMatrix([["a", "b"]]));
  assert.ok(
    "error" in
      parseRelationMatrix([
        ["", "", "Doc A", "Doc B"],
        ["geen", "nummer", "x"],
      ]),
  );
  // Een kolom "Ja" met kruisjes wordt gemeld en overgeslagen.
  const yes = parseRelationMatrix(pastedRows("N\t\tJa\tDoc\n4.1\tContext\tx\t"));
  assert.ok(!("error" in yes));
  assert.match(yes.warnings[0], /Ja/);
});

test("hulpfuncties", () => {
  assert.equal(isMark("X"), true);
  assert.equal(isMark(""), false);
  assert.equal(isMark(true), true);
  assert.equal(clauseOf(2), "2");
  assert.equal(clauseOf("4."), "4");
  assert.equal(clauseOf("B.1"), null);
  assert.equal(cleanTitle("Hoofdstuk 3 – Personeel"), "Personeel");
  assert.equal(cleanTitle("3.2. Afnemers"), "Afnemers");
  assert.equal(cleanTitle("ISO 9001"), "ISO 9001");
  assert.equal(parentClause("2.1.3", new Set(["2", "2.1"])), "2.1");
  assert.equal(parentClause("2.5.1", new Set(["2", "2.1"])), "2");
  assert.equal(parentClause("2", new Set(["2"])), null);
  assert.equal(isChapterNumber("1.2"), true);
  assert.equal(isChapterNumber("2.10"), true);
  assert.equal(isChapterNumber("B.4"), true);
  assert.equal(isChapterNumber("1.3.3b"), false);
  assert.equal(isChapterNumber("20251124"), false);
  assert.equal(isChapterNumber(null), false);
});

test("matchDocument", () => {
  const docs = [
    { id: "a", documentNumber: "2.3.4", title: "Inkoop" },
    { id: "b", documentNumber: null, title: "RI&E + plan van aanpak" },
    { id: "c", documentNumber: "PR-9", title: "Facturatie" },
  ];
  assert.equal(matchDocument({ number: "2.3.4", title: "inkoop" }, docs)?.id, "a");
  assert.equal(matchDocument({ number: null, title: "RI&E  + plan van aanpak" }, docs)?.id, "b");
  assert.equal(matchDocument({ number: "1.1", title: "RI&E + plan van aanpak" }, docs)?.id, "b");
  assert.equal(matchDocument({ number: "2.3.9", title: "Facturatie" }, docs), null);
  assert.equal(matchDocument({ number: null, title: "Onbekend" }, docs), null);
});

test("matrixLayout: volgorde van het handboek", () => {
  const sections = [
    { id: "s2", number: "2.1", title: "Procedures", sortOrder: 20 },
    { id: "s1", number: "1.1", title: "Algemeen", sortOrder: 10 },
  ];
  const doc = (id: string, documentNumber: string | null, handbookSectionId: string | null, matrixOrder: number | null) => ({
    id,
    documentNumber,
    title: id,
    handbookSectionId,
    matrixOrder,
  });
  const cols = matrixLayout(sections, [
    doc("los", null, null, 5),
    doc("b", "2.1.2", "s2", null),
    doc("a", "2.1.1", "s2", null),
    doc("v", "1.1.1", "s1", 11),
    doc("vreemd", "9.9", null, null),
  ]);
  assert.deepEqual(
    cols.map((c) => (c.kind === "chapter" ? `[${c.title}]` : c.doc.id)),
    ["los", "[Algemeen]", "v", "[Procedures]", "a", "b", "[Niet in de handboekindeling]", "vreemd"],
  );
});

test("matrixRowKind: hoofdstuk, kopregel en normeis", async () => {
  const { matrixRowKind, HEADING_REASON } = await import("./relation-matrix");
  const row = (clause: string, childCount = 0, notApplicable = false, notApplicableReason: string | null = null) => ({
    clause,
    childCount,
    notApplicable,
    notApplicableReason,
  });
  assert.equal(matrixRowKind(row("2")), "chapter");
  assert.equal(matrixRowKind(row("2.1", 3)), "heading");
  assert.equal(matrixRowKind(row("2.4", 0, true, HEADING_REASON)), "heading");
  assert.equal(matrixRowKind(row("2.4", 0, true, "Niet van toepassing volgens de relatiematrix")), "requirement");
  assert.equal(matrixRowKind(row("2.1.1")), "requirement");
});

test("hoofdstukken herkennen uit te zetten en instelling weergave", () => {
  const r = parseRelationMatrix(rows, { chapters: false });
  assert.ok(!("error" in r));
  assert.ok(r.columns.every((c) => c.kind === "document"));
  assert.equal(r.columns.length, 6);
  assert.deepEqual(parseRelationMatrixSettings(undefined), { chapterColumns: "grey" });
  assert.deepEqual(parseRelationMatrixSettings('{"chapterColumns":"hidden"}'), { chapterColumns: "hidden" });
  assert.deepEqual(parseRelationMatrixSettings('{"chapterColumns":"rood"}'), { chapterColumns: "grey" });
  assert.deepEqual(parseRelationMatrixSettings("{kapot"), { chapterColumns: "grey" });
});
