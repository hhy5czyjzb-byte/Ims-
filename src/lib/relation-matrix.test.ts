import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanTitle, clauseOf, isMark, matchDocument, parentClause, parseRelationMatrix, pastedRows } from "./relation-matrix";

// Verzonnen voorbeeld met dezelfde opbouw als een relatietabel uit een handboek.
const rows = [
  ["NORM-X (test)", null, "Niet gebruikt", "Werkinstructie A", "Handboek beleid", "Formulier B"],
  [null, null, "9.9", "1.1", "2.3.4", "B.2.1"],
  [2, "Hoofdstuk 2 – Eisen aan de aannemer"],
  ["2.1", "Managementsysteem"],
  ["2.1.1", "Algemene eisen"],
  ["2.1.2", "Handboek", null, "x", "X"],
  ["2.4", "Inkoop", null, null, null, "x"],
  ["2.1.1", "Leveranciersbeoordeling", null, null, "x"],
  ["2.4.2", "Inkoopgegevens", null, null, null, "✓"],
  ["5.1", "3.1. Productbladen", null, "x"],
  [null, "losse tekst"],
];

test("parseRelationMatrix: kop, nummers, kruisjes en dubbele paragraaf", () => {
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
  assert.deepEqual(r.documents, [
    { number: "1.1", title: "Werkinstructie A" },
    { number: "2.3.4", title: "Handboek beleid" },
    { number: "B.2.1", title: "Formulier B" },
  ]);
  assert.deepEqual(r.skippedColumns, ["Niet gebruikt"]);
  assert.deepEqual(r.links, [
    [3, 0],
    [3, 1],
    [4, 2],
    [5, 1],
    [6, 2],
    [7, 0],
  ]);
});

test("parseRelationMatrix: zonder nummerregel, geplakt en foutmeldingen", () => {
  const r = parseRelationMatrix(pastedRows("Eis\tTitel\tDoc A\tDoc B\n4.1\tContext\tx\t\n4.2\tBelanghebbenden\t\tx"));
  assert.ok(!("error" in r));
  assert.deepEqual(r.documents, [
    { number: null, title: "Doc A" },
    { number: null, title: "Doc B" },
  ]);
  assert.equal(r.links.length, 2);
  assert.ok("error" in parseRelationMatrix([["a", "b"]]));
  assert.ok(
    "error" in
      parseRelationMatrix([
        ["", "", "Doc A", "Doc B"],
        ["geen", "nummer", "x"],
      ]),
  );
  assert.match(
    (
      parseRelationMatrix([
        ["", "", "Doc A", "Doc B"],
        ["4.1", "Context"],
      ]) as { error: string }
    ).error,
    /kruisjes/,
  );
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
