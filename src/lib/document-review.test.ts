import { test } from "node:test";
import assert from "node:assert/strict";
import { nextRevision, parseDocumentSettings, revisionDueCutoff, revisionState } from "./document-review";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

test("parseDocumentSettings: standaard 12 maanden, alleen geldige waarden", () => {
  assert.deepEqual(parseDocumentSettings(null), { reviewMonths: 12 });
  assert.deepEqual(parseDocumentSettings('{"reviewMonths":24}'), { reviewMonths: 24 });
  assert.deepEqual(parseDocumentSettings('{"reviewMonths":0}'), { reviewMonths: 12 });
  assert.deepEqual(parseDocumentSettings('{"reviewMonths":2.5}'), { reviewMonths: 12 });
  assert.deepEqual(parseDocumentSettings("kapot"), { reviewMonths: 12 });
});

test("revisie: een document dat minder dan een jaar geleden is herzien, is niet verlopen", () => {
  const today = d("2026-12-04");
  // Herzien in maart 2026 → volgende revisie maart 2027: actueel.
  assert.equal(revisionState(nextRevision(d("2026-03-15"), 12), today), "ok");
  // Herzien op 20-12-2025 → volgende revisie 20-12-2026: binnen 30 dagen.
  assert.equal(revisionState(nextRevision(d("2025-12-20"), 12), today), "soon");
  // Herzien op 01-12-2025 → 01-12-2026 is voorbij: verlopen.
  assert.equal(revisionState(nextRevision(d("2025-12-01"), 12), today), "overdue");
  // Vandaag zelf is nog niet verlopen.
  assert.equal(revisionState(d("2026-12-04"), today), "soon");
  assert.equal(revisionState(null, today), "none");
  // Termijn van 24 maanden.
  assert.equal(revisionState(nextRevision(d("2025-06-01"), 24), today), "ok");
});

test("revisionDueCutoff: zelfde uitkomst als revisionState voor het filter", () => {
  const today = d("2026-12-04");
  const cutoff = revisionDueCutoff(today, 12);
  assert.equal(cutoff.toISOString().slice(0, 10), "2026-01-03");
  for (const rev of ["2025-12-01", "2025-12-20", "2026-01-03", "2026-01-04", "2026-03-15"]) {
    const due = d(rev) <= cutoff;
    const state = revisionState(nextRevision(d(rev), 12), today);
    assert.equal(due, state === "overdue" || state === "soon", rev);
  }
});
