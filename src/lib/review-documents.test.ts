import { test } from "node:test";
import assert from "node:assert/strict";
import { compareReviewDocuments, REVIEW_DOCUMENT_KINDS, reviewDocumentComparator, reviewDocumentUrlProblem, titleFromUrl } from "./review-documents";

test("reviewDocumentUrlProblem", () => {
  assert.equal(reviewDocumentUrlProblem("https://voorbeeld.sharepoint.com/sites/kwaliteit/MR.pptx"), null);
  assert.match(reviewDocumentUrlProblem("")!, /Vul/);
  assert.match(reviewDocumentUrlProblem("http://voorbeeld.nl/a.pdf")!, /https/);
  assert.match(reviewDocumentUrlProblem("geen link")!, /geldige/);
});

test("titleFromUrl", () => {
  assert.equal(titleFromUrl("https://x.sharepoint.com/sites/k/Gedeelde%20documenten/Managementreview%202025.pptx"), "Managementreview 2025");
  assert.equal(titleFromUrl("https://x.sharepoint.com/:w:/r/sites/k/_layouts/15/Doc.aspx?file=Notulen_MR_2025.docx&action=default"), "Notulen MR 2025");
  assert.equal(titleFromUrl("https://x.sharepoint.com/:p:/s/k/EaBcDeFgHiJkLmNoPqRsTuVwXyZ012345"), "");
  assert.equal(titleFromUrl("kapot"), "");
});

test("compareReviewDocuments: op soort, dan volgorde van toevoegen", () => {
  const d = (kind: string, n: number) => ({ kind, sortOrder: 0, createdAt: new Date(2026, 0, n) });
  const list = [d("Bijlage", 1), d("Eigen soort", 2), d("Notulen", 3), d("presentatie", 4), d("Bijlage", 0)];
  assert.deepEqual(
    list.sort(compareReviewDocuments).map((x) => `${x.kind}${x.createdAt.getDate()}`),
    ["presentatie4", "Notulen3", "Bijlage31", "Bijlage1", "Eigen soort2"],
  );
});

test("volgorde volgens de eigen keuzelijst", () => {
  assert.ok(REVIEW_DOCUMENT_KINDS.includes("Notulen"));
  const d = (kind: string) => ({ kind, sortOrder: 0, createdAt: new Date(2026, 0, 1) });
  const cmp = reviewDocumentComparator(["Notulen", "Agenda", "Presentatie"]);
  assert.deepEqual(
    [d("Presentatie"), d("Overig"), d("Agenda"), d("Notulen")].sort(cmp).map((x) => x.kind),
    ["Notulen", "Agenda", "Presentatie", "Overig"],
  );
});
