import { test } from "node:test";
import assert from "node:assert/strict";
import { classify, parseAuditWorkbook, parseDateCell, shortTitle } from "@/lib/audit-import";

test("hulpfuncties: datum, titel, classificatie", () => {
  assert.equal(parseDateCell(new Date(Date.UTC(2026, 9, 8))), "2026-10-08");
  assert.equal(parseDateCell("8-10-2026"), "2026-10-08");
  assert.equal(parseDateCell(""), null);
  assert.equal(shortTitle("Het energie- en CO2-beleid is:\n- gecommuniceerd"), "Het energie- en CO2-beleid is");
  assert.ok(shortTitle("woord ".repeat(60)).length <= 160);
  assert.deepEqual(classify("Goed", "Geen"), { result: "CONFORM", classification: null });
  assert.deepEqual(classify("Afwijking", "Major"), { result: "FINDING", classification: "MAJOR" });
  assert.deepEqual(classify("Afwijking", "Minor"), { result: "FINDING", classification: "MINOR" });
  assert.deepEqual(classify("Afwijking", ""), { result: "FINDING", classification: "MINOR" });
  assert.deepEqual(classify("Observatie", "Geen"), { result: "FINDING", classification: "OBSERVATION" });
  assert.deepEqual(classify("Verbetermogelijkheid", "Geen"), { result: "FINDING", classification: "OBSERVATION", prefix: "Verbetermogelijkheid: " });
  assert.deepEqual(classify("", ""), { result: "NOT_ASSESSED", classification: null });
});

const general = [
  ["Interne audit - Trede 1"],
  ["Algemene gegevens - Organisatie", null, null, "Effectiviteit van het managementsysteem"],
  ["Organisatie:", "Voorbeeld BV", null, "Het systeem werkt goed."],
  ["Omvang:", "Klein"],
  ["Datum:", new Date(Date.UTC(2026, 9, 8))],
  ["Auditor(s):", "Auditor A"],
  ["Auditee(s): ", "Auditee B"],
  ["Doelstelling:", "Toetsen of het systeem voldoet."],
];
const part1 = [
  ["EIS", "OMSCHRIJVING", "TYPE\nBEVINDING", "TYPE\nAFWIJKING", "TOELICHTING BEVINDING"],
  ["Uitleg over minor en major"],
  ["4.1", "Grenzen bepaald", "Observatie", "Geen", "Nog niet volledig beschreven"],
  ["4.2", "Omvang vastgesteld", "Afwijking", "Minor", "Niet op basis van omzet"],
  ["5.2", "Beleid vastgesteld", "Goed", "Geen", "In het jaarverslag"],
  [null, "Beleid gecommuniceerd", "Verbetermogelijkheid", "Geen", "Kan breder"],
];
const part2 = [
  [
    "EIS",
    "OMSCHRIJVING",
    "SCORE 2e",
    "TYPE\nBEVINDING",
    "TOELICHTING",
    "SCORE 1e",
    "TYPE\nBEVINDING",
    "TOELICHTING",
    "SCORE initieel",
    "TYPE\nBEVINDING",
    "TOELICHTING",
    "CORRIGENDE MAATREGEL",
    "VERANTWOORDELIJKE",
    "PLANNING",
  ],
  ["Per eis kent de auditor een puntenscore toe. Hierbij geldt dat elke eis minstens met een 7 beoordeeld moet worden."],
  ["Invalshoek A"],
  ["1.A.1", "Kwantitatief inzicht", null, null, null, null, null, null, "9"],
  ["1.A.1-1", "Energiebalans", null, null, null, null, null, null, null, "Afwijking", "Factoren verouderd", "Factoren aangepast", "Eelco", "Afgerond"],
  [null, "Energiebeoordeling", null, null, null, null, null, null, null, "Goed", "Uitgevoerd"],
  ["Project", "Projecten", null, null, null, null, null, null, null, "Goed", "Geen projecten"],
  ["Invalshoek B"],
  ["1.B.1", "Doelstellingen", "10", null, null, null, null, null, "8"],
  ["1.B.1-1", "CO2-doelstelling", "10", "Goed", "Na herbeoordeling op orde", null, null, null, null, "Verbetermogelijkheid", "Initieel"],
  [null, "GEMIDDELDE SCORE PER INVALSHOEK", "SCORE", "MINIMALE SCORE BENODIGD"],
  [null, "Invalshoek A", "0", "≥ 9,0", null, null, null, null, "9", "≥ 9,0"],
];

test("interne audit CO2-prestatieladder omgezet naar de opzet van de app: eisen als boom, checklist, bevindingen en acties", () => {
  const p = parseAuditWorkbook({ Algemeen: general, "Deel 1": part1, "Deel 2": part2 }, "IA_Handboek_4.0_Trede_1.xlsx");
  assert.equal(p.title, "Interne audit CO2-prestatieladder – Trede 1 (handboek 4.0)");
  assert.equal(p.date, "2026-10-08");
  assert.equal(p.auditor, "Auditor A");
  assert.match(p.scope!, /Auditee\(s\): Auditee B/);
  assert.match(p.scope!, /Doelstelling: Toetsen/);
  assert.match(p.conclusion!, /Het systeem werkt goed/);

  const req = (c: string) => p.requirements.find((r) => r.clause === c);
  assert.equal(req("5.2b")?.parentClause, "Deel 1");
  assert.equal(req("Invalshoek A")?.parentClause, "Deel 2");
  assert.equal(req("1.A.1")?.parentClause, "Invalshoek A");
  assert.equal(req("1.A.1-1b")?.parentClause, "1.A.1");
  assert.equal(req("1.A.1-P")?.parentClause, "1.A.1");
  assert.equal(p.requirements.filter((r) => r.title === "Invalshoek A").length, 1, "samenvatting onderaan is geen eis");

  const item = (c: string) => p.items.find((i) => i.clause === c)!;
  assert.equal(item("4.1").finding?.classification, "OBSERVATION");
  assert.equal(item("4.2").finding?.classification, "MINOR");
  assert.equal(item("5.2").result, "CONFORM");
  assert.equal(item("5.2b").finding?.classification, "OBSERVATION");
  assert.equal(item("5.2b").finding?.description, "Verbetermogelijkheid: Kan breder");
  assert.equal(
    p.items.find((i) => i.clause === "1.A.1"),
    undefined,
    "hoofdeis is alleen een groep; scores worden niet overgenomen",
  );
  assert.equal(item("1.A.1-1").finding?.classification, "MINOR");
  assert.deepEqual(item("1.A.1-1").action, { title: "Factoren aangepast", owner: "Eelco", done: true, planning: "Afgerond" });
  assert.equal(item("1.A.1-1b").result, "CONFORM");
  // De meest recente ingevulde ronde telt (2e herbeoordeling: Goed).
  assert.equal(item("1.B.1-1").result, "CONFORM");
  assert.equal(p.warnings.length, 0);
});

test("zonder Deel 1 en Deel 2: duidelijke foutmelding", () => {
  assert.throws(() => parseAuditWorkbook({ Blad1: [["x"]] }), /Deel 1/);
});
