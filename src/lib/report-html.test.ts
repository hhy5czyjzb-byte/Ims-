import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanEditorHtml, htmlIsEmpty, inlineImageIds, isHtml, mergeSlotPhotos, richToHtml, sanitizeReportHtml } from "@/lib/report-html";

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

test("mergeSlotPhotos: foto's naar de tekst, alleen vaste plekken blijven", () => {
  const id = (n: number) => `0d8f1c3e-1111-4222-8333-94445555666${n}`;
  const r = mergeSlotPhotos(
    { statement: "## Inleiding\nTekst", planText: "### Maatregel 1\n[foto:maatregel1]\nTekst", organisation: "", peers: "<p>al html</p>" },
    { statement: id(1), maatregel1: id(2), organisation: id(3), cover: id(4), signature: id(5) },
  );
  assert.ok(r.changed);
  assert.equal(r.texts.statement, `<p><img src="/co2/rapportage/afbeelding/${id(1)}" alt="" /></p><h3>Inleiding</h3><p>Tekst</p>`);
  assert.match(r.texts.planText, new RegExp(`<h4>Maatregel 1</h4><p><img src="/co2/rapportage/afbeelding/${id(2)}"`));
  assert.equal(r.texts.organisation, `<p><img src="/co2/rapportage/afbeelding/${id(3)}" alt="" /></p>`);
  assert.equal(r.texts.peers, "<p>al html</p>");
  assert.deepEqual(r.images, { cover: id(4), signature: id(5) });
  assert.deepEqual(inlineImageIds(r.texts).sort(), [id(1), id(2), id(3)].sort());
  assert.equal(mergeSlotPhotos(r.texts, r.images).changed, false);
});

test("sanitizeReportHtml: grootte en plaats van een afbeelding blijven, andere klassen niet", () => {
  const src = "/co2/rapportage/afbeelding/0d8f1c3e-1111-4222-8333-944455556666";
  assert.equal(
    sanitizeReportHtml(`<p><img src="${src}" class="img-md img-left is-selected evil" /></p>`),
    `<p><img src="${src}" class="img-md img-left" /></p>`,
  );
});
