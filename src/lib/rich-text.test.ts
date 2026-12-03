import { test } from "node:test";
import assert from "node:assert/strict";
import { parseDocument } from "htmlparser2";
import type { ChildNode } from "domhandler";
import { inlineHtml, nodesToRich, richHtml, richToEditorHtml, richToPlain, type RNode } from "./rich-text";

/** HTML → RNode-boom (in de browser doet de editor dit met de DOM). */
function tree(html: string): RNode[] {
  const conv = (nodes: ChildNode[]): RNode[] =>
    nodes.flatMap((n): RNode[] => {
      if (n.type === "text") return [{ type: "text", text: n.data }];
      if (n.type === "tag") return [{ type: "el", tag: n.name.toLowerCase(), href: n.attribs.href ?? null, children: conv(n.children) }];
      return [];
    });
  return conv(parseDocument(html, { decodeEntities: true }).children);
}
const roundTrip = (md: string) => nodesToRich(tree(richToEditorHtml(md)));

test("gewone tekst blijft gewone tekst, ook VCA** en sterretjes", () => {
  assert.deepEqual(richHtml("Eén regel\nnog een"), { html: "Eén regel<br>nog een", block: false });
  assert.equal(inlineHtml("VCA** en VCA* en 4 * 5"), "VCA** en VCA* en 4 * 5");
  assert.equal(inlineHtml("<script>alert(1)</script>"), "&lt;script&gt;alert(1)&lt;/script&gt;");
  for (const t of ["VCA** certificaat", "a * b", "Regel 1\n\nRegel 2", "C:\\map\\bestand", "8.3 niet van toepassing"]) assert.equal(roundTrip(t), t);
});

test("opmaak wordt veilige HTML", () => {
  assert.equal(inlineHtml("dit is **vet** en *schuin*"), "dit is <strong>vet</strong> en <em>schuin</em>");
  assert.equal(inlineHtml("[site](https://a.nl/?x=1&y=2)"), '<a href="https://a.nl/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">site</a>');
  assert.equal(inlineHtml("[kwaad](javascript:alert(1))"), "[kwaad](javascript:alert(1))");
  const r = richHtml("### Kop\nTekst\n- een\n- twee\n\n3. drie");
  assert.equal(r.block, true);
  assert.equal(r.html, '<h4>Kop</h4><p>Tekst</p><ul><li>een</li><li>twee</li></ul><ol><li value="3">drie</li></ol>');
});

test("editor → opmaaktaal en terug", () => {
  assert.equal(
    nodesToRich(tree("<div>Hallo <b>wereld </b></div><div><br></div><div><i>schuin</i></div>")),
    "Hallo **wereld** \n\n*schuin*".replace(" \n", "\n"),
  );
  assert.equal(nodesToRich(tree("Eerste<div>Tweede</div><ul><li>a</li><li><b>b</b></li></ul><ol><li>x</li></ol>")), "Eerste\nTweede\n- a\n- **b**\n1. x");
  assert.equal(
    nodesToRich(tree('<p>Zie <a href="https://x.nl">dit</a> en <a href="javascript:x">dat</a></p><h2>Kop</h2>')),
    "Zie [dit](https://x.nl) en dat\n### Kop",
  );
  // Geplakt uit Word: spans en stijlen vallen weg, tabellen worden regels
  assert.equal(nodesToRich(tree('<p><span style="font-weight:bold">a</span></p><table><tr><td>1</td><td>2</td></tr></table>')), "a\n1 | 2");
  for (const md of ["**vet** en *cursief*\n- een\n- twee", "### Kop\ntekst", "Zie [dit](https://x.nl)", "een *ster* \\*letterlijk"])
    assert.equal(roundTrip(md), md);
});

test("richToPlain haalt de opmaaktekens weg", () => {
  assert.equal(richToPlain("### Kop\n**vet** en *cursief* [site](https://x.nl)\n- punt"), "Kop\nvet en cursief site (https://x.nl)\n- punt");
  assert.equal(richToPlain("VCA** blijft"), "VCA** blijft");
});

test("vet en cursief midden in een woord, maar niet bij VCA** of 4 * 5", () => {
  assert.equal(inlineHtml("Z**vet** normaal"), "Z<strong>vet</strong> normaal");
  assert.equal(inlineHtml("VCA** en VCA**-gecertificeerd"), "VCA** en VCA**-gecertificeerd");
  assert.equal(inlineHtml("**let op:** dit"), "<strong>let op:</strong> dit");
  assert.equal(inlineHtml("(*zie bijlage*)"), "(<em>zie bijlage</em>)");
  assert.equal(nodesToRich(tree("<div>Z<b>vet</b> a*b</div>")), "Z**vet** a\\*b");
  assert.equal(roundTrip("a\\*b en VCA**"), "a\\*b en VCA**");
});
