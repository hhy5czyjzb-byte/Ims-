import { test } from "node:test";
import assert from "node:assert/strict";
import {
  categoryLight,
  certificateState,
  DEFAULT_CRITERIA,
  derivedValue,
  hasValidCertificate,
  isOverdue,
  nextRoundVersion,
  parseNameList,
  parseThresholds,
  proposeVerdict,
  releaseProblems,
  scoreProblems,
  visibleScores,
  type ScoreRow,
} from "@/lib/supplier-evaluation";

const v = (...values: (string | null)[]) => values.map((value) => ({ value }));
const d = (s: string) => new Date(`${s}T00:00:00Z`);

test("eindoordeel: alles G of max. 2× M = goedgekeurd; 3+ M of 1 S = voorwaardelijk; 2+ S = afgekeurd", () => {
  assert.equal(proposeVerdict(v("G", "G", "G")), "APPROVED");
  assert.equal(proposeVerdict(v("G", "M", "M")), "APPROVED");
  assert.equal(proposeVerdict(v("M", "M", "M")), "CONDITIONAL");
  assert.equal(proposeVerdict(v("G", "S")), "CONDITIONAL");
  assert.equal(proposeVerdict(v("S", "S", "G")), "REJECTED");
  assert.equal(proposeVerdict(v(null, null)), null);
  // JA telt als G, NEE als M
  assert.equal(proposeVerdict(v("JA", "NEE", "M")), "APPROVED");
  assert.equal(proposeVerdict(v("NEE", "M", "M")), "CONDITIONAL");
  // instelbare drempels
  assert.equal(proposeVerdict(v("M", "M", "M"), { rejectS: 2, conditionalS: 1, conditionalM: 4 }), "APPROVED");
  assert.equal(proposeVerdict(v("S"), { rejectS: 1, conditionalS: 1, conditionalM: 3 }), "REJECTED");
});

test("drempels uit de instelling, met standaardwaarden", () => {
  assert.deepEqual(parseThresholds(null), { rejectS: 2, conditionalS: 1, conditionalM: 3 });
  assert.deepEqual(parseThresholds('{"conditionalM":4}'), { rejectS: 2, conditionalS: 1, conditionalM: 4 });
  assert.deepEqual(parseThresholds('{"rejectS":0}'), { rejectS: 2, conditionalS: 1, conditionalM: 3 });
  assert.deepEqual(parseThresholds("onzin"), { rejectS: 2, conditionalS: 1, conditionalM: 3 });
});

test("stoplicht per categorie", () => {
  assert.equal(categoryLight(v("G", "G")), "green");
  assert.equal(categoryLight(v("G", "M")), "orange");
  assert.equal(categoryLight(v("G", "NEE")), "orange");
  assert.equal(categoryLight(v("S", null)), "red");
  assert.equal(categoryLight(v("G", null)), "open");
  assert.equal(categoryLight([]), "na");
});

test("certificaten: geldig op datum, VCA-criteria vervallen, ISO 14001 afleiden", () => {
  const certs = [
    { kind: "VCA" as const, validUntil: d("2025-06-30") },
    { kind: "ISO14001" as const, validUntil: null },
  ];
  assert.equal(hasValidCertificate(certs, "VCA", d("2025-06-30")), true);
  assert.equal(hasValidCertificate(certs, "VCA", d("2025-07-01")), false);
  assert.equal(hasValidCertificate(certs, "ISO9001", d("2025-01-01")), false);
  assert.equal(derivedValue("ISO14001", certs, d("2025-12-31")), "JA");
  assert.equal(derivedValue("ISO9001", certs, d("2025-12-31")), "NEE");
  const rows = [{ onlyWithoutVca: false }, { onlyWithoutVca: true }];
  assert.equal(visibleScores(rows, true).length, 1);
  assert.equal(visibleScores(rows, false).length, 2);
});

test("indienen: alles beoordeeld, toelichting bij M/S en bij afwijken van het certificaat", () => {
  const rows: ScoreRow[] = [
    { category: "QUALITY", scoreType: "GMS", onlyWithoutVca: false, value: "M", note: "", description: "Leverbetrouwbaarheid" },
    { category: "QUALITY", scoreType: "GMS", onlyWithoutVca: false, value: null, description: "Prijs" },
    { category: "ENVIRONMENT", scoreType: "YES_NO", onlyWithoutVca: false, deriveFrom: "ISO14001", value: "JA", description: "ISO 14001" },
  ];
  const p = scoreProblems(rows, { certs: [], on: d("2025-12-31") });
  assert.equal(p.length, 3);
  assert.match(p[0], /1 criterium is nog niet beoordeeld/);
  assert.match(p[1], /Leverbetrouwbaarheid/);
  assert.match(p[2], /afwijkt van het certificaat/);
  assert.deepEqual(scoreProblems([{ category: "QUALITY", scoreType: "GMS", onlyWithoutVca: false, value: "S", note: "Twee keer te laat geleverd" }]), []);
});

test("vrijgeven: reden bij afwijken, verbeteractie bij voorwaardelijk/afgekeurd", () => {
  assert.deepEqual(releaseProblems({ verdict: "APPROVED", proposed: "APPROVED", openActions: 0 }), []);
  assert.equal(releaseProblems({ verdict: "APPROVED", proposed: "CONDITIONAL", openActions: 0 }).length, 1);
  assert.equal(releaseProblems({ verdict: "APPROVED", proposed: "CONDITIONAL", reason: "Klacht was eenmalig", openActions: 0 }).length, 0);
  assert.match(releaseProblems({ verdict: "CONDITIONAL", proposed: "CONDITIONAL", openActions: 0 })[0], /verbeteractie/);
  assert.match(releaseProblems({ verdict: null, proposed: null, openActions: 0 })[0], /eindoordeel/);
});

test("versie, certificaatstatus, achterstallig en geplakte namen", () => {
  assert.equal(nextRoundVersion(2025, []), "2025.01");
  assert.equal(nextRoundVersion(2025, ["2025.01", "2024.03", "2025.02"]), "2025.03");
  const today = d("2026-01-01");
  assert.equal(certificateState(d("2025-12-31"), today), "expired");
  assert.equal(certificateState(d("2026-02-15"), today), "expiring");
  assert.equal(certificateState(d("2026-06-01"), today), "valid");
  assert.equal(certificateState(null, today), "valid");
  assert.equal(isOverdue({ status: "DRAFT", round: { dueDate: d("2025-12-31"), status: "OPEN" } }, today), true);
  assert.equal(isOverdue({ status: "RELEASED", round: { dueDate: d("2025-12-31"), status: "OPEN" } }, today), false);
  assert.deepEqual(parseNameList("ACV\n  Testo \n\nacv\nRexel / Onexis;Jumo"), ["ACV", "Testo", "Rexel / Onexis", "Jumo"]);
  assert.equal(DEFAULT_CRITERIA.length, 10);
  assert.equal(DEFAULT_CRITERIA.filter((c) => c.onlyWithoutVca).length, 1);
});

test("bijlage per ronde: criteria als kolommen met codes, n.v.t. bij VCA-gecertificeerd, aantallen en oordelen", async () => {
  const { roundMatrix } = await import("@/lib/supplier-export");
  const sc = (
    category: "QUALITY" | "ENVIRONMENT" | "VCA",
    description: string,
    sortOrder: number,
    value: string | null,
    onlyWithoutVca = false,
    note: string | null = null,
  ) => ({
    category,
    description,
    sortOrder,
    value,
    onlyWithoutVca,
    note,
  });
  const base = { evaluator: null, date: null, verdictReason: null, summary: null, actions: [] };
  const m = roundMatrix([
    {
      ...base,
      supplier: { name: "Bèta", type: "SUBCONTRACTOR", critical: true },
      status: "RELEASED",
      vca: true,
      proposed: "APPROVED",
      verdict: "APPROVED",
      scores: [sc("QUALITY", "Prijs", 20, "G"), sc("QUALITY", "Kwaliteit", 10, "M", false, "Eén keer te laat"), sc("VCA", "PMO", 10, null, true)],
    },
    {
      ...base,
      supplier: { name: "Alfa", type: "SUPPLIER", critical: true },
      status: "DRAFT",
      vca: false,
      proposed: null,
      verdict: null,
      scores: [sc("QUALITY", "Kwaliteit", 10, "S"), sc("ENVIRONMENT", "ISO 14001", 10, "NEE"), sc("VCA", "PMO", 10, "G", true)],
    },
  ]);
  assert.deepEqual(
    m.columns.map((c) => `${c.code} ${c.description}`),
    ["K1 Kwaliteit", "K2 Prijs", "M1 ISO 14001", "V1 PMO"],
  );
  assert.deepEqual(
    m.rows.map((r) => r.supplier.name),
    ["Alfa", "Bèta"],
  );
  assert.deepEqual(m.rows[0].values, ["S", "", "Nee", "G"]);
  assert.deepEqual(m.rows[1].values, ["M", "G", "", "n.v.t."]);
  assert.deepEqual(m.rows[1].notes, [{ code: "K1", description: "Kwaliteit", value: "M", note: "Eén keer te laat" }]);
  assert.deepEqual(m.rows[0].counts, { G: 1, M: 1, S: 1, open: 0 });
  assert.deepEqual(m.verdicts, { APPROVED: 1, CONDITIONAL: 0, REJECTED: 0, open: 1 });
});

test("n.v.t.: telt niet mee in het oordeel, is geen open vraag en vraagt geen toelichting", () => {
  assert.equal(proposeVerdict(v("G", "NVT", "NVT")), "APPROVED");
  assert.equal(proposeVerdict(v("NVT", "NVT")), null);
  assert.equal(categoryLight(v("NVT", "NVT")), "na");
  assert.equal(categoryLight(v("G", "NVT")), "green");
  assert.deepEqual(scoreProblems([{ category: "VCA", scoreType: "GMS", onlyWithoutVca: false, value: "NVT", note: "" }]), []);
});
