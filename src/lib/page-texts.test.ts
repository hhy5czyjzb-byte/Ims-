import { test } from "node:test";
import assert from "node:assert/strict";
import { pagePattern, parsePageTexts } from "@/lib/page-texts";

test("paginapatroon: ids worden [id], query en slash aan het eind vallen weg", () => {
  assert.equal(pagePattern("/audits/cmx3u3flq003a7dny9exefada/bevindingen/cmx415afn00067dyx0de1e6ko"), "/audits/[id]/bevindingen/[id]");
  assert.equal(pagePattern("/acties?tab=audit"), "/acties");
  assert.equal(pagePattern("/audits/checklists/"), "/audits/checklists");
  assert.equal(pagePattern("/"), "/");
  assert.equal(pagePattern("/co2/rapportage/afbeelding/550e8400-e29b-41d4-a716-446655440000"), "/co2/rapportage/afbeelding/[id]");
});

test("paginateksten lezen: alleen gevulde teksten, kapotte waarde = leeg", () => {
  assert.deepEqual(parsePageTexts('{"/audits":"Eigen tekst","/x":"  ","/y":3}'), { "/audits": "Eigen tekst" });
  assert.deepEqual(parsePageTexts("geen json"), {});
  assert.deepEqual(parsePageTexts(null), {});
});
