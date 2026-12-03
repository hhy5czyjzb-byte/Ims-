import { test } from "node:test";
import assert from "node:assert/strict";
import type { ReadSheet } from "./xlsx-read";
import { codesInText, groupName, isProgramV2, monthFromText, parseProgramV2, quarterFromText } from "./audit-program-v2";

function sheet(name: string, rows: Record<string, string>): ReadSheet {
  return { name, merges: [], cells: new Map(Object.entries(rows).map(([ref, value]) => [ref, { value }])) };
}

const program = sheet("Auditprogramma", {
  A1: "Auditprogramma 2027–2029",
  A5: "Code",
  B5: "Audit",
  C5: "Soort",
  D5: "Onderdelen / locaties",
  E5: "Normen",
  F5: "Laatst uitgevoerd (basis)",
  G5: "Focus",
  H5: "2026 (lopend)",
  L5: "2027",
  P5: "2028",
  T5: "2029",
  X5: "Auditor / CI",
  Y5: "Auditnummer(s)",
  Z5: "Opmerking",
  ...Object.fromEntries([..."HIJKLMNOPQRSTUVW"].map((c, i) => [`${c}6`, `Q${(i % 4) + 1}`])),
  A7: "A. Intern – ISO 9001 en VCA**: 5 audits per jaar (2 vaste + 3 roulerende)",
  A8: "S",
  B8: "Systeemaudit",
  C8: "Jaarlijks vast",
  D8: "Directie, QHSE",
  F8: "Directie AUD-23-01 (2023); MAR AUD-25-06 (nov 2025)",
  M8: "P",
  Q8: "P",
  U8: "P",
  A9: "P1",
  B9: "Beton Twente",
  C9: "Proces/locatie",
  L9: "P",
  A10: "V",
  B10: "VCA-systeemaudit",
  C10: "Jaarlijks vast",
  K10: "U",
  N10: "p",
  Y10: "AUD-26-12 (2026)",
  A11: "B. Extern – certificatie-audits (ter informatie)",
  A12: "E1",
  B12: "ISO 9001 extern",
  C12: "Extern",
  F12: "AUD-25-09 (Q4 2025); oude planning AUD-26-xx",
  X12: "Normec",
  A14: "Aantal interne audits per jaar",
});

const units = sheet("Onderdelen", {
  A3: "Bedrijfsonderdeel",
  B3: "Onderdeel / locatie",
  C3: "Normen",
  D3: "Laatst geaudit",
  E3: "Auditnr",
  F3: "Bron",
  G3: "Audit nieuw programma",
  A4: "Staf",
  B4: "Directie",
  D4: "Q2 2023",
  E4: "AUD-23-01",
  G4: "S (jaarlijks)",
  A5: "Rouwmaat Hengelo",
  B5: "Betoncentrale Hengelo",
  D5: "Nooit",
  E5: "–",
  G5: "P1",
});

const coverage = sheet("Normdekking", {
  A7: "Norm",
  B7: "Par.",
  C7: "Onderwerp",
  D7: "Opmerking (versie 2026)",
  E7: "AUD-25-06",
  F7: "AUD-26-12",
  S7: "S",
  T7: "V",
  A8: "ISO 9001:2026",
  A9: "ISO 9001",
  B9: "4.3",
  C9: "Toepassingsgebied",
  D9: "Nieuw",
  S9: "x",
  A10: "VCA**",
  B10: "1.5",
  C10: "Interne audits",
  F10: "x",
  T10: "X",
});

const executed = sheet("Uitgevoerde audits", {
  A3: "Auditnr",
  B3: "Datum",
  C3: "Onderwerp / scope",
  D3: "Onderdelen",
  A4: "AUD-25-06",
  B4: "18-11-2025",
  C4: "MAR",
  A5: "AUD-26-12",
  B5: "dec 2026",
});

test("herkent het nieuwe programma", () => {
  assert.equal(isProgramV2([coverage, program]), true);
  assert.equal(isProgramV2([coverage]), false);
});

test("leest audits, kopjes, P/U en frequentie", () => {
  const p = parseProgramV2([program, units, coverage, executed, sheet("Toelichting", { A1: "Toelichting", A2: "Waarom", A3: "Omdat het kan." })]);
  assert.deepEqual(
    p.items.map((i) => i.code),
    ["S", "P1", "V", "E1"],
  );
  const [s, p1, v, e1] = p.items;
  assert.equal(s.group, "A. Intern – ISO 9001 en VCA**");
  assert.equal(s.frequencyMonths, 12);
  assert.equal(p1.frequencyMonths, 36);
  assert.deepEqual(
    v.cells.map((c) => `${c.year}Q${c.quarter}${c.mark}`),
    ["2026Q4U", "2027Q3P"],
  );
  assert.deepEqual(v.auditCodes, [{ code: "AUD-26-12", year: 2026 }]);
  assert.equal(e1.kind, "EXTERNAL");
  assert.equal(e1.group, "B. Extern – certificatie-audits");
  assert.deepEqual(e1.basisCodes, [{ code: "AUD-25-09", quarter: { year: 2025, quarter: 4 } }]);
  assert.deepEqual(
    s.basisCodes.map((b) => b.code),
    ["AUD-23-01", "AUD-25-06"],
  );
  assert.deepEqual(p.years, [2026, 2027, 2028, 2029]);
  assert.equal(p.rationale, "Waarom\n\nOmdat het kan.");
});

test("leest onderdelen, normdekking en uitgevoerde audits", () => {
  const p = parseProgramV2([program, units, coverage, executed]);
  assert.deepEqual(p.units[0], {
    group: "Staf",
    name: "Directie",
    norms: null,
    itemCode: "S",
    last: { year: 2023, quarter: 2 },
    lastAudit: "AUD-23-01",
    source: null,
  });
  assert.equal(p.units[1].last, null);
  assert.equal(p.units[1].lastAudit, null);
  assert.deepEqual(p.coverage, [
    { norm: "ISO 9001", clause: "4.3", title: "Toepassingsgebied", note: "Nieuw", audits: [], items: ["S"], edition: "2026" },
    { norm: "VCA**", clause: "1.5", title: "Interne audits", note: null, audits: ["AUD-26-12"], items: ["V"], edition: null },
  ]);
  assert.deepEqual(
    p.executed.map((e) => [e.code, e.month]),
    [
      ["AUD-25-06", { year: 2025, month: 11 }],
      ["AUD-26-12", { year: 2026, month: 12 }],
    ],
  );
});

test("hulpjes voor datums en nummers", () => {
  assert.deepEqual(quarterFromText("okt 2025"), { year: 2025, quarter: 4 });
  assert.deepEqual(quarterFromText("Q2 2026"), { year: 2026, quarter: 2 });
  assert.equal(quarterFromText("2025"), null);
  assert.deepEqual(monthFromText("02-05-2025"), { year: 2025, month: 5 });
  assert.equal(groupName("C. Extern – audits (ter informatie): x"), "C. Extern – audits");
  const codes = codesInText("extern AUD-26-08 (Q2 2026); AUD-26-xx; RIK-23-039 (Q4 2023)");
  assert.deepEqual(
    codes.map((c) => [c.code, c.quarter?.quarter ?? null]),
    [
      ["AUD-26-08", 2],
      ["RIK-23-039", 4],
    ],
  );
});
