import { test } from "node:test";
import assert from "node:assert/strict";
import {
  clauseTokens,
  matchNormColumn,
  normKey,
  normSummary,
  parseKind,
  parseNeedCell,
  parsePastedMatrix,
  resolveClause,
  rowStatus,
  SUGGESTED_MATRIX,
} from "./document-matrix";

const norms = [
  { id: "n1", code: "ISO 9001" },
  { id: "n2", code: "VCA**" },
  { id: "n3", code: "SVMS-007" },
];

test("normKey en kolomkoppen", () => {
  assert.equal(normKey("ISO 9001:2015"), "iso9001");
  assert.equal(normKey("VCA**"), "vca");
  assert.equal(matchNormColumn("VCA", norms)?.id, "n2");
  assert.equal(matchNormColumn("svms 007", norms)?.id, "n3");
  assert.equal(matchNormColumn("ISO 9001 (2015)", norms)?.id, "n1");
  assert.equal(matchNormColumn("ISO 14001", norms), null);
  assert.equal(matchNormColumn("", norms), null);
});

test("parseNeedCell", () => {
  assert.equal(parseNeedCell(""), null);
  assert.equal(parseNeedCell("n.v.t."), null);
  assert.equal(parseNeedCell("-"), null);
  assert.deepEqual(parseNeedCell("x"), { need: "REQUIRED", clause: null });
  assert.deepEqual(parseNeedCell("Ja"), { need: "REQUIRED", clause: null });
  assert.deepEqual(parseNeedCell("§ 7.5.3"), { need: "REQUIRED", clause: "7.5.3" });
  assert.deepEqual(parseNeedCell("aanbevolen"), { need: "RECOMMENDED", clause: null });
  assert.deepEqual(parseNeedCell("(6.1)"), { need: "RECOMMENDED", clause: "6.1" });
  assert.deepEqual(parseNeedCell("Aanbevolen: 8.1"), { need: "RECOMMENDED", clause: "8.1" });
  assert.deepEqual(parseNeedCell("x - 4.3"), { need: "REQUIRED", clause: "4.3" });
});

test("parseKind", () => {
  assert.equal(parseKind("Registratie"), "RECORD");
  assert.equal(parseKind("bewaren"), "RECORD");
  assert.equal(parseKind("Procedure"), "DOCUMENT");
  assert.equal(parseKind(""), null);
});

test("parsePastedMatrix: kop, normkolommen, kopjes en velden", () => {
  const text = [
    "Document\tSoort\tISO 9001\tVCA\tSVMS-007\tBewaartermijn\tOnbekend",
    "Beleid",
    "Beleidsverklaring\tDocument\t5.2\t1.1\tx\t\t",
    "Toolboxverslagen\tRegistratie\t\tx\t(4.1)\t5 jaar\tiets",
    "\t\t\t\t",
  ].join("\n");
  const m = parsePastedMatrix(text, norms);
  assert.equal(m.error, null);
  assert.deepEqual(
    m.normColumns.map((c) => c.code),
    ["ISO 9001", "VCA**", "SVMS-007"],
  );
  assert.deepEqual(m.unknownColumns, ["Onbekend"]);
  assert.equal(m.rows.length, 2);
  const [a, b] = m.rows;
  assert.equal(a.name, "Beleidsverklaring");
  assert.equal(a.groupName, "Beleid");
  assert.equal(a.groupFromHeading, true);
  assert.equal(a.kind, "DOCUMENT");
  assert.deepEqual(a.cells.n1, { need: "REQUIRED", clause: "5.2" });
  assert.deepEqual(a.cells.n3, { need: "REQUIRED", clause: null });
  assert.equal(b.kind, "RECORD");
  assert.equal(b.retention, "5 jaar");
  assert.equal(b.cells.n1, null);
  assert.deepEqual(b.cells.n3, { need: "RECOMMENDED", clause: "4.1" });
});

test("parsePastedMatrix: puntkomma, zonder naamkolom en foutmeldingen", () => {
  const m = parsePastedMatrix("Onderdeel;SVMS-007\nDocumentenmatrix;x", norms);
  assert.equal(m.error, null);
  assert.equal(m.rows[0].name, "Documentenmatrix");
  assert.match(parsePastedMatrix("Document\nA", norms).error ?? "", /kopregel/);
  assert.match(parsePastedMatrix("Document\tFoo\nA\tx", norms).error ?? "", /normcode/);
});

test("clauseTokens en resolveClause", () => {
  assert.deepEqual(clauseTokens("7.5, 8.2.3 en 9.2"), ["7.5", "8.2.3", "9.2"]);
  assert.deepEqual(clauseTokens(null), []);
  const existing = new Set(["8", "8.2", "9.2"]);
  assert.equal(resolveClause("8.2.3.2", existing), "8.2");
  assert.equal(resolveClause("9.2", existing), "9.2");
  assert.equal(resolveClause("4.3", existing), null);
});

test("rowStatus en normSummary", () => {
  const today = new Date("2026-12-04T00:00:00Z");
  assert.equal(rowStatus({ moduleKey: null, documents: [] }, today, 12), "missing");
  assert.equal(rowStatus({ moduleKey: null, documents: [{ revisionDate: null, removedInSource: true }] }, today, 12), "missing");
  assert.equal(rowStatus({ moduleKey: "audits", documents: [] }, today, 12), "present");
  assert.equal(rowStatus({ moduleKey: null, documents: [{ revisionDate: new Date("2025-01-01"), removedInSource: false }] }, today, 12), "overdue");
  assert.equal(rowStatus({ moduleKey: null, documents: [{ revisionDate: new Date("2026-06-01"), removedInSource: false }] }, today, 12), "present");
  const rows = [
    { status: "present" as const, norms: [{ normId: "n1", need: "REQUIRED" as const }] },
    { status: "missing" as const, norms: [{ normId: "n1", need: "REQUIRED" as const }] },
    { status: "overdue" as const, norms: [{ normId: "n1", need: "REQUIRED" as const }] },
    { status: "missing" as const, norms: [{ normId: "n1", need: "RECOMMENDED" as const }] },
    { status: "missing" as const, norms: [{ normId: "n2", need: "REQUIRED" as const }] },
  ];
  assert.deepEqual(normSummary(rows, "n1"), { required: 3, recommended: 1, present: 1, overdue: 1, missing: 1, pct: 67 });
  assert.equal(normSummary(rows, "n9").pct, 0);
});

test("voorstel: unieke namen en geldige paragrafen", () => {
  const names = SUGGESTED_MATRIX.map((s) => s.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  for (const s of SUGGESTED_MATRIX) {
    assert.ok(s.norms.length > 0, s.name);
    for (const n of s.norms) assert.ok(clauseTokens(n.clause).length > 0, `${s.name} ${n.norm}`);
  }
});
