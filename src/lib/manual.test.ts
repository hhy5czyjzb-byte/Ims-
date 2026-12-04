import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { MANUAL, searchManual } from "./manual";

test("handleiding: elke link gaat naar een bestaande pagina, ids zijn uniek", () => {
  const ids = MANUAL.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const c of MANUAL)
    for (const s of c.sections)
      for (const l of s.links ?? []) {
        const path = l.href.split(/[?#]/)[0];
        assert.ok(existsSync(join("src/app/(app)", path, "page.tsx")), `${c.id}: ${l.href} bestaat niet`);
      }
});

test("searchManual: alle woorden moeten voorkomen, alleen de treffers blijven over", () => {
  assert.equal(searchManual("").length, MANUAL.length);
  const r = searchManual("oorzaak gereed");
  assert.ok(r.some((c) => c.id === "acties"));
  for (const c of r) assert.ok(c.sections.length > 0);
  assert.equal(searchManual("xyzzy-bestaat-niet").length, 0);
  const mail = searchManual("HERINNERINGSMAIL");
  assert.ok(mail.some((c) => c.id === "mijn-werk"));
});
