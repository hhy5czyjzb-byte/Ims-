import { test } from "node:test";
import assert from "node:assert/strict";
import { bestMatch, documentScore, normalizeTitle, splitDoc, suggestDocuments, titleSimilarity } from "./document-match";

test("splitDoc: nummer vooraan en extensie", () => {
  assert.deepEqual(splitDoc({ documentNumber: null, title: "1.3.3b Relatiematrix SVMS 007.xlsx" }), { number: "1.3.3b", title: "relatiematrix svms 007" });
  assert.deepEqual(splitDoc({ documentNumber: "PR-09", title: "PR-09 Inkoop" }), { number: "pr-09", title: "inkoop" });
  assert.deepEqual(splitDoc({ documentNumber: "2.1", title: "Handboek" }), { number: "2.1", title: "handboek" });
  assert.equal(normalizeTitle("  Werkplek-inspectie (WPI) "), "werkplek inspectie wpi");
});

test("titleSimilarity", () => {
  assert.equal(titleSimilarity("inkoop", "inkoop"), 1);
  assert.equal(titleSimilarity("inkoop", "procedure inkoop"), 0.8);
  assert.ok(titleSimilarity("lmra kaart", "kaart lmra uitvoering") > 0.5);
  assert.equal(titleSimilarity("inkoop", "facturatie"), 0);
});

test("documentScore en suggestDocuments", () => {
  const placeholder = { id: "p", documentNumber: "1.3.3b", title: "Relatiematrix SVMS 007" };
  const docs = [
    { id: "p", documentNumber: "1.3.3b", title: "Relatiematrix SVMS 007" },
    { id: "sp", documentNumber: null, title: "1.3.3b_Relatiematrix_SVMS_007_06.xlsx" },
    { id: "x", documentNumber: "4.1", title: "Inkoopprocedure" },
    { id: "y", documentNumber: null, title: "Relatiematrix VCA" },
  ];
  assert.equal(documentScore(placeholder, docs[0]), 100);
  const s = suggestDocuments(placeholder, docs);
  assert.deepEqual(
    s.map((d) => d.id),
    ["sp"],
  );
  assert.ok(s[0].score >= 70);
});

test("bestMatch: alleen bij duidelijke overeenkomst", () => {
  const docs = [
    { id: "a", documentNumber: "2.3.4", title: "Inkoop" },
    { id: "b", documentNumber: null, title: "2.3.5 Klachtenprocedure.docx" },
    { id: "c", documentNumber: null, title: "Toolbox" },
    { id: "d", documentNumber: null, title: "toolbox" },
  ];
  assert.equal(bestMatch({ number: "2.3.4", title: "inkoop" }, docs)?.id, "a");
  assert.equal(bestMatch({ number: "2.3.5", title: "Klachtenprocedure" }, docs)?.id, "b");
  assert.equal(bestMatch({ number: "9.9", title: "Inkoop" }, docs), null);
  assert.equal(bestMatch({ number: null, title: "Toolbox" }, docs), null, "twee even goede = twijfel");
  assert.equal(bestMatch({ number: null, title: "Iets anders" }, docs), null);
});
