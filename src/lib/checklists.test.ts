import { test } from "node:test";
import assert from "node:assert/strict";
import { findingClassFor, collapsibleSections, groupBySection, parseAnswer, parsePastedQuestions, questionOptionGroups, questionStats } from "@/lib/checklists";
import { parseAuditDocument, parseDocDate, parseRefs, type DocBlock } from "@/lib/checklist-doc-import";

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
  assert.equal(parseAnswer("Verbeterpunt"), "PARTLY");
  assert.equal(parseAnswer("Er is al veel verbeterd, ga zo door"), "NOT_ASSESSED");
  assert.equal(parseAnswer("Kritische tekortkoming op de normeis"), "NO");
  assert.equal(parseAnswer("VGM risico"), "PARTLY");
  assert.equal(parseAnswer("Prima"), "YES");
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
  assert.equal(p.auditee, "Persoon B (Uitvoerder)");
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

test("auditrapport ISO/VCA met referentiekolommen: paragrafen per regel en voor de hele audit", () => {
  const refDoc: DocBlock[] = [
    { kind: "heading", text: "Auditbevindingen" },
    {
      kind: "table",
      rows: [
        ["Managementsysteem", "Auditbewijs / Bevinding", "Referentie", "", "", "Conclusie", "Advies / Maatregel"],
        ["Onderwerp", "", "9", "14", "VCA/ SCL", "", ""],
        ["Functieomschrijving", "Aanwezig.", "5.3", "5.3", "", "Voldoet", "-"],
        ["Doelen", "Niet SMART.", "5.2 H6\n7.3", "", "1.31.4", "Voldoet deels", "Doelen SMART maken."],
        ["Meetmiddelen", "Kalibratie verlopen.", "7.1.58.5", "", "RIE", "Kritische tekortkoming op de normeis", "Kalibreren."],
        ["Rondgang", "Zie foto's", "", "", "x", "VGM risico", "Opruimen."],
        ["Continu verbeteren", "Loopt.", "10.3H5", "H10", "", "Er is al veel verbeterd", ""],
      ],
    },
  ];
  const p = parseAuditDocument(refDoc, "AUD-25-01_Rapportage_interne_audits_Transport_en_Milieutechniek_02-05-2025.docx");
  assert.equal(p.title, "Interne audit Transport en Milieutechniek (AUD-25-01)");
  assert.equal(p.code, "AUD-25-01");
  assert.equal(p.normHint, null);
  assert.equal(p.questions.length, 5);
  assert.deepEqual(p.questions[1].refs, [
    { norm: "ISO 9001", clause: "5.2" },
    { norm: "ISO 9001", clause: "6" },
    { norm: "ISO 9001", clause: "7.3" },
    { norm: "VCA", clause: "1.3" },
    { norm: "VCA", clause: "1.4" },
  ]);
  assert.equal(p.questions[1].answer, "PARTLY");
  assert.equal(p.questions[1].notes, "Niet SMART.");
  assert.equal(p.questions[1].advice, "Doelen SMART maken.");
  assert.deepEqual(
    p.questions[2].refs?.map((r) => `${r.norm} ${r.clause}`),
    ["ISO 9001 7.1.5", "ISO 9001 8.5", "VCA 2.1"],
  );
  assert.equal(p.questions[2].answer, "NO");
  assert.deepEqual(p.questions[3].refs, [], "alleen een kruisje zonder nummer: geen paragraaf");
  assert.equal(p.questions[3].answer, "PARTLY");
  assert.deepEqual(
    p.questions[4].refs?.map((r) => `${r.norm} ${r.clause}`),
    ["ISO 9001 10.3", "ISO 9001 5", "ISO 14001 10"],
  );
  assert.equal(p.questions[4].answer, "NOT_ASSESSED");
  assert.equal(p.coverage.length, 13);
  assert.match(p.warnings.join(" "), /1 conclusies zijn vrije tekst/);
});

test("referenties uit een cel", () => {
  assert.deepEqual(
    parseRefs("ISO 9001", "4.4 8.5       7.1").map((r) => r.clause),
    ["4.4", "8.5", "7.1"],
  );
  assert.deepEqual(
    parseRefs("VCA", "RI&E, 3.5").map((r) => r.clause),
    ["2.1", "3.5"],
  );
  assert.deepEqual(parseRefs("ISO 9001", "x"), []);
  assert.deepEqual(
    parseRefs("ISO 9001", "10.2 10.3").map((r) => r.clause),
    ["10.2", "10.3"],
  );
});

test("keuzelijst van vragen per kopje", () => {
  const g = questionOptionGroups([
    { id: "1", section: "H2", clause: "2.1", question: "Vraag A?" },
    { id: "2", section: null, clause: null, question: "Vraag B?" },
  ]);
  assert.deepEqual(g, [
    { label: "H2", options: [{ value: "1", label: "2.1 Vraag A?" }] },
    { label: "Vragen", options: [{ value: "2", label: "Vraag B?" }] },
  ]);
});

test("collapsibleSections: vraag zonder kopje hoort bij het kopje erboven", () => {
  const q = (id: string, section: string | null) => ({ id, section });
  const groups = collapsibleSections([q("a", null), q("b", "2.5 Meting"), q("c", "2.5 Meting"), q("d", null), q("e", "2.6 VGM"), q("f", null)]);
  assert.deepEqual(
    groups.map((g) => [g.section, g.items.map((i) => i.id).join("")]),
    [
      [null, "a"],
      ["2.5 Meting", "bcd"],
      ["2.6 VGM", "ef"],
    ],
  );
  assert.deepEqual(collapsibleSections([]), []);
});
