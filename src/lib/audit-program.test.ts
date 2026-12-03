import { test } from "node:test";
import assert from "node:assert/strict";
import { cycleState, isPlaceholder, nextOwnCode, ownCode, parseAuditProgramWorkbook, parseFrequency, quarterMid, timelineSegments } from "@/lib/audit-program";
import type { ReadCell, ReadSheet } from "@/lib/xlsx-read";

test("frequentie, eigen auditnummer en planningsdatum", () => {
  assert.equal(parseFrequency("Elke 1,5 jaar"), 18);
  assert.equal(parseFrequency("Elke 1.5 jaar"), 18);
  assert.equal(parseFrequency("Elk jaar"), 12);
  assert.equal(parseFrequency("Elke 3 jaar"), 36);
  assert.equal(parseFrequency("Periodiek"), null);
  assert.equal(ownCode("Interne audit BRL SVMS-007 (AUD-26-01)"), "AUD-26-01");
  assert.equal(ownCode("AUDI-26-06"), "AUDI-26-06");
  assert.equal(ownCode("Interne audit"), null);
  assert.ok(isPlaceholder("AUD-26-XX") && isPlaceholder("AUD-26-") && isPlaceholder("RIK-YY-XXX") && !isPlaceholder("AUD-26-07"));
  assert.equal(quarterMid({ year: 2026, quarter: 2 }).toISOString().slice(0, 10), "2026-05-15");
});

const today = new Date(Date.UTC(2026, 11, 2)); // Q4 2026
const done = (y: number, m: number) => ({
  status: "COMPLETED" as const,
  plannedDate: new Date(Date.UTC(y, m, 15)),
  completedDate: new Date(Date.UTC(y, m, 15)),
});
const planned = (y: number, m: number) => ({ status: "PLANNED" as const, plannedDate: new Date(Date.UTC(y, m, 15)), completedDate: null });

test("cyclus per onderdeel: te laat, binnenkort, gepland, op schema", () => {
  assert.equal(cycleState(18, [done(2024, 1)], [], today).kind, "overdue"); // Q1 2024 + 6 kwartalen = Q3 2025
  assert.equal(cycleState(18, [done(2025, 7)], [], today).kind, "due-soon"); // Q3 2025 + 6 = Q1 2027
  assert.equal(cycleState(18, [done(2025, 7), planned(2027, 1)], [], today).kind, "planned");
  assert.equal(cycleState(18, [done(2025, 7)], [{ year: 2027, quarter: 3 }], today).kind, "planned-late");
  assert.equal(cycleState(36, [done(2026, 4)], [], today).kind, "ok");
  assert.equal(cycleState(12, [], [], today).kind, "never");
  assert.equal(cycleState(12, [], [{ year: 2027, quarter: 1 }], today).kind, "planned");
  assert.equal(cycleState(null, [done(2025, 1)], [], today).kind, "periodic");
  const s = cycleState(18, [done(2025, 7)], [], today);
  assert.deepEqual(s.nextDue, { year: 2027, quarter: 1 });
  assert.match(s.label, /Q1 2027/);
});

function sheet(name: string, cells: Record<string, string | ReadCell>): ReadSheet {
  return { name, merges: [], cells: new Map(Object.entries(cells).map(([k, v]) => [k, typeof v === "string" ? { value: v } : v])) };
}

test("auditprogramma uit Excel: onderdelen, kopjes, kwartalen, status uit de kleur, team en matrix", () => {
  const plan = sheet("Auditplanning", {
    A5: "Afdeling/BU/onderdeel",
    C5: "Minimale audit frequentie",
    D5: "Externe auditor/organisatie",
    E5: "2025",
    I5: "2026",
    M5: "Legenda",
    E6: "Q1",
    F6: "Q2",
    G6: "Q3",
    H6: "Q4",
    I6: "Q1",
    J6: "Q2",
    K6: "Q3",
    L6: "Q4",
    A11: "Staff -  ISO 9001 & ISO 14001",
    A12: "Directie",
    C12: "Elke 1,5 jaar",
    D12: "Kader",
    G12: { value: "AUD-25-04", fill: { theme: 6, tint: 0.4 } },
    J12: "x",
    A13: "HR",
    C13: "Elk jaar",
    I13: { value: "AUD-26-07 AUD-26-08", fill: { theme: 6 } },
    K13: "AUD-26-xx",
    A20: "Management systemen",
    A21: "ISO 9001",
    C21: "Elk jaar",
    D21: "Normec NCK",
    H21: { value: "AUD-25-09", fill: { rgb: "FFF78989" } },
  });
  const why = sheet("Afweging min. auditfrequentie", { A2: "Afwegingen", A4: "Uitgangspunten." });
  const team = sheet("Audit team and skills", {
    A2: "Name",
    B2: "ISO 9001",
    C2: "VCA",
    A3: "Auditor A",
    B3: { value: "", fill: { rgb: "FF92D050" } },
    A4: "Auditor B",
    C4: "x",
  });
  const matrix = sheet("Auditmatrix", { A1: "Afdeling", B1: "Paragrafen", A2: "Directie & QHSE", B2: "ISO 9001: 4,5" });
  const p = parseAuditProgramWorkbook([plan, why, team, matrix]);
  assert.equal(p.items.length, 3);
  const [dir, hr, iso] = p.items;
  assert.equal(dir.group, "Staff – ISO 9001 & ISO 14001");
  assert.equal(dir.frequencyMonths, 18);
  assert.deepEqual(dir.cells, [
    { year: 2025, quarter: 3, token: "AUD-25-04", done: true, external: false },
    { year: 2026, quarter: 2, token: "x", done: false, external: false },
  ]);
  assert.equal(dir.focus, "ISO 9001: 4,5");
  assert.deepEqual(
    hr.cells.map((c) => c.token),
    ["AUD-26-07", "AUD-26-08", "AUD-26-XX"],
  );
  assert.equal(iso.group, "Management systemen");
  assert.equal(iso.kind, "EXTERNAL");
  assert.equal(iso.cells[0].external, true);
  assert.equal(iso.cells[0].done, false);
  assert.equal(p.rationale, "Afwegingen\n\nUitgangspunten.");
  assert.deepEqual(p.team, {
    columns: ["ISO 9001", "VCA"],
    rows: [
      { name: "Auditor A", skills: ["ISO 9001"] },
      { name: "Auditor B", skills: ["VCA"] },
    ],
  });
  assert.deepEqual(p.years, [2025, 2026]);
});

test("tijdlijn: afgedekt, bijna verlopen, te laat en nog open", () => {
  // venster Q1 2024 (8096) t/m Q4 2026; nu = Q4 2026 (8107)
  const q = (y: number, k: number) => y * 4 + k - 1;
  const segs = timelineSegments(
    18,
    [
      { at: q(2024, 1), kind: "done" },
      { at: q(2026, 1), kind: "done" },
    ],
    q(2026, 4),
    q(2024, 1),
    q(2027, 1),
  );
  assert.deepEqual(segs, [
    { start: q(2024, 1), end: q(2025, 1), kind: "covered" },
    { start: q(2025, 1), end: q(2025, 3), kind: "expiring" },
    { start: q(2025, 3), end: q(2026, 1), kind: "overdue" },
    { start: q(2026, 1), end: q(2027, 1), kind: "covered" },
  ]);
  // nog nooit geaudit: verleden = te laat, vanaf nu = open
  assert.deepEqual(timelineSegments(12, [], q(2026, 4), q(2026, 1), q(2027, 1)), [
    { start: q(2026, 1), end: q(2026, 4), kind: "overdue" },
    { start: q(2026, 4), end: q(2027, 1), kind: "open" },
  ]);
  assert.deepEqual(timelineSegments(null, [{ at: q(2026, 1), kind: "done" }], q(2026, 4), q(2026, 1), q(2027, 1)), []);
});

test("nextOwnCode: volgende vrije nummer per jaar", () => {
  const titles = ["AUD-27-01 – Interne audit S", "AUD-27-07 Projecten", "AUD-26-12 VCA", "Interne audit zonder nummer", "AUD-27-xx projectie"];
  assert.equal(nextOwnCode(titles, 2027), "AUD-27-08");
  assert.equal(nextOwnCode(titles, 2028), "AUD-28-01");
  assert.equal(nextOwnCode([], 2026), "AUD-26-01");
});
