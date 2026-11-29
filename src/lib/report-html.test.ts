import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanEditorHtml, htmlIsEmpty, isHtml, richToHtml, sanitizeReportHtml } from "@/lib/report-html";

test("richToHtml: eenvoudige opmaak wordt HTML voor de editor", () => {
  const html = richToHtml("## Inleiding\nTekst & meer\n\n- een\n- twee\n\nNaam | Taak\nDirectie |\nDave | Leiding\n\n[foto:maatregel1]", {
    maatregel1: "0d8f1c3e-1111-4222-8333-944455556666",
  });
  assert.match(html, /^<h3>Inleiding<\/h3><p>Tekst &amp; meer<\/p><ul><li>een<\/li><li>twee<\/li><\/ul>/);
  assert.match(html, /<thead><tr><th>Naam<\/th><th>Taak<\/th><\/tr><\/thead>/);
  assert.match(html, /<td colspan="2"><strong>Directie<\/strong><\/td>/);
  assert.match(html, /<img src="\/co2\/rapportage\/afbeelding\/0d8f1c3e-1111-4222-8333-944455556666"/);
  assert.equal(richToHtml("   "), "");
});

test("sanitizeReportHtml en lege tekst", () => {
  assert.ok(isHtml("<p>a</p>") && !isHtml("## kop"));
  const s = sanitizeReportHtml(
    '<p onclick="x()">a<script>b</script></p><img src="https://evil/x.png"><img src="/co2/rapportage/afbeelding/0d8f1c3e-1111-4222-8333-944455556666">',
  );
  assert.equal(s, '<p>a</p><img src="/co2/rapportage/afbeelding/0d8f1c3e-1111-4222-8333-944455556666" />');
  assert.ok(htmlIsEmpty("<p><br></p><p>&nbsp;</p>"));
  assert.equal(cleanEditorHtml("<p><br></p>"), "");
  assert.equal(cleanEditorHtml("<h2>Kop</h2>"), "<h3>Kop</h3>");
});
