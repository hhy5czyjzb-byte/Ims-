import { test } from "node:test";
import assert from "node:assert/strict";
import { findingClassFor, groupBySection, parseAnswer, parsePastedQuestions, parseQuestionGrid, questionStats } from "@/lib/checklists";
import { parseAuditDocument, parseDocDate, type DocBlock } from "@/lib/checklist-doc-import";

test("vragen plakken: regels, kopjes, nummers en kolommen uit Excel", () => {
  const q = parsePastedQuestions(
    "# Hoofdstuk 2\n2.1.1 Is er een managementsysteem?\n\nIs de RI&E actueel?\nHoofdstuk 3 – Personeel:\n3.1.2. Zijn PBM verstrekt?\n4.1\tIs er een procedure?\tProcedure inzien\n",
  );
  assert.deepEqual(q[0], { section: "Hoofdstuk 2", clause: "2.1.1", question: "Is er een managementsysteem?", guidance: null });
  assert.equal(q[1].clause, null);
  assert.equal(q[1].section, "Hoofdstuk 2");
  assert.equal(q[2].section, "Hoofdstuk 3 – Personeel");
  assert.equal(q[2].clause, "3.1.2");
  assert.deepEqual(q[3], { section: "Hoofdstuk 3 – Personeel", clause: "4.1", question: "Is er een procedure?", guidance: "Procedure inzien" });
  assert.equal(parsePastedQuestions("Kopje\tNr\tVraag\tBewijs\nH2\t2.1\tVraag A\tB").length, 1);
});

test("antwoorden, classificatie, tellingen en groepen", () => {
  assert.equal(parseAnswer("Voldoet"), "YES");
  assert.equal(parseAnswer("Voldoet deels"), "PARTLY");
  assert.equal(parseAnswer("Voldoet niet"), "NO");
  assert.equal(parseAnswer("N.v.t."), "NOT_APPLICABLE");
  assert.equal(parseAnswer(""), "NOT_ASSESSED");
  assert.equal(findingClassFor("PARTLY"), "OBSERVATION");
  assert.equal(findingClassFor("NO"), "MINOR");
  assert.equal(findingClassFor("YES"), null);
  assert.deepEqual(questionStats(["YES", "PARTLY", "NOT_ASSESSED"]), { total: 3, assessed: 2, yes: 1, partly: 1, no: 0, na: 0 });
  assert.deepEqual(
    groupBySection([{ section: "A" }, { section: "A" }, { section: null }]).map((g) => g.items.length),
    [2, 1],
  );
  assert.equal(parseDocDate("14 januari 2026"), "2026-01-14");
  assert.equal(parseDocDate("15-01-2026"), "2026-01-15");
});

const header = ["Artikel", "Auditvragen (bewijs/registraties)", "Auditbewijs/ Bevinding", "Conclusie", "Advies/ Maatregel"];
const doc: DocBlock[] = [
  { kind: "label", text: "Doelstelling van de interne audit" },
  { kind: "para", text: "Vaststellen of processen voldoen." },
  { kind: "label", text: "Scope van de interne audit" },
  { kind: "para", text: "BRL SVMS‑007, sloop Infra." },
  { kind: "label", text: "Managementsamenvatting & Conclusie" },
  { kind: "para", text: "Het systeem is stabiel." },
  { kind: "label", text: "Conclusie" },
  { kind: "para", text: "Rouwmaat voldoet aan de eisen." },
  { kind: "para", text: "Auditor: Auditor A\nDatum vaststelling: 14 januari 2026" },
  {
    kind: "table",
    rows: [
      ["Onderwerp", "Afdeling", "Functionaris", "Naam", "Auditdatum"],
      ["BRL SVMS 007", "Infra", "Uitvoerder", "Persoon B", "15-01-2026"],
    ],
  },
  { kind: "heading", text: "Hoofdstuk 2 – Eisen te stellen aan de sloopaannemer" },
  {
    kind: "table",
    rows: [
      header,
      ["2.1.1", "Is er een managementsysteem?", "Geborgd in handboek.", "Voldoet", "-"],
      ["2.2", "Is er een organogram?", "Niet aangetroffen.", "Voldoet deels", "Organogram publiceren."],
    ],
  },
  { kind: "heading", text: "Hoofdstuk 4 – Eisen te stellen aan het proces" },
  {
    kind: "table",
    rows: [header, ["4.2", "Voor <10 m³?", "Voeren we niet uit.", "N.v.t.", "-"], ["4.3", "Werkplan?", "Ontbreekt.", "Voldoet niet", "Werkplan maken."]],
  },
];

test("auditverslag in Word omgezet: gegevens, kopjes, antwoorden en adviezen", () => {
  const p = parseAuditDocument(doc, "AUD-26-01_SVMS_007_audit.docx");
  assert.equal(p.title, "Interne audit BRL SVMS-007 (AUD-26-01)");
  assert.equal(p.normHint, "SVMS-007");
  assert.equal(p.date, "2026-01-15", "auditdatum uit het auditplan gaat voor op de datum van vaststelling");
  assert.equal(p.auditor, "Auditor A");
  assert.match(p.scope!, /sloop Infra/);
  assert.match(p.scope!, /Doelstelling: Vaststellen/);
  assert.match(p.scope!, /Auditplan:\n- BRL SVMS 007 – Infra – Uitvoerder – Persoon B \(15-01-2026\)/);
  assert.match(p.conclusion!, /stabiel[\s\S]*voldoet aan de eisen/);
  assert.equal(p.questions.length, 4);
  assert.deepEqual(p.questions[1], {
    section: "Hoofdstuk 2 – Eisen te stellen aan de sloopaannemer",
    clause: "2.2",
    question: "Is er een organogram?",
    notes: "Niet aangetroffen.",
    answer: "PARTLY",
    advice: "Organogram publiceren.",
  });
  assert.equal(p.questions[0].advice, null);
  assert.equal(p.questions[2].answer, "NOT_APPLICABLE");
  assert.equal(p.questions[3].answer, "NO");
  assert.equal(p.warnings.length, 0);
});

test("invulraster: bestaande vragen, kopjes en nieuwe regels", () => {
  const g = parseQuestionGrid([
    ["clause_a", " 2.1 "],
    ["question_a", "Nieuwe tekst?"],
    ["answer_a", "YES"],
    ["notes_a", ""],
    ["section__a,b", "Hoofdstuk 2"],
    ["new_section", "Hoofdstuk 9"],
    ["new_clause_1", "9.1"],
    ["new_question_1", "Extra vraag?"],
    ["new_question_2", ""],
  ]);
  assert.deepEqual(g.rows.get("a"), { clause: "2.1", question: "Nieuwe tekst?", answer: "YES", notes: null });
  assert.deepEqual(g.sections, [{ ids: ["a", "b"], section: "Hoofdstuk 2" }]);
  assert.deepEqual(g.newRows, [{ section: "Hoofdstuk 9", clause: "9.1", question: "Extra vraag?", guidance: null }]);
});
