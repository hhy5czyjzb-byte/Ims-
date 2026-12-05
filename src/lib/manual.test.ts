import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { NAV } from "./menu";
import { addedSectionKey, buildManual, defaultSection, defaultSectionKey, MANUAL, parseManualEdits, searchManual } from "./manual";
import { MANUAL_IMAGES } from "./manual-images";

test("handleiding: elke link gaat naar een bestaande pagina, ids en sleutels zijn uniek", () => {
  const ids = MANUAL.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  const keys = MANUAL.flatMap((c) => c.sections.map((s) => defaultSectionKey(c.id, s.title)));
  assert.equal(new Set(keys).size, keys.length);
  for (const c of MANUAL)
    for (const s of c.sections)
      for (const l of s.links ?? []) {
        const path = l.href.split(/[?#]/)[0];
        assert.ok(existsSync(join("src/app/(app)", path, "page.tsx")), `${c.id}: ${l.href} bestaat niet`);
      }
});

test("handleiding: inlezen staat alleen bij de eerste inrichting", () => {
  for (const c of MANUAL.filter((c) => c.id !== "inrichting"))
    for (const s of c.sections) {
      assert.doesNotMatch(s.text, /\binlezen|\bimport/i, `${c.id}: ${s.title}`);
      for (const l of s.links ?? []) assert.doesNotMatch(l.href, /import/, `${c.id}: ${l.href}`);
    }
});

test("handleiding: hoofdstukken in de volgorde van het menu, eerste inrichting als laatste", () => {
  const chapterFor: Record<string, string> = { "/beheer": "stamgegevens" };
  const positions = NAV.flatMap((g) => g.items)
    .map((i) => MANUAL.findIndex((c) => c.id === (chapterFor[i.href] ?? i.href.slice(1))))
    .filter((i) => i >= 0);
  assert.ok(positions.length >= 15, "de meeste menu-onderdelen hebben een hoofdstuk");
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
    "volgorde wijkt af van het menu",
  );
  assert.equal(MANUAL.at(-1)?.id, "inrichting");
});

test("searchManual: alle woorden moeten voorkomen, alleen de treffers blijven over", () => {
  assert.equal(searchManual("", MANUAL).length, MANUAL.length);
  const r = searchManual("oorzaak gereed", MANUAL);
  assert.ok(r.some((c) => c.id === "acties"));
  for (const c of r) assert.ok(c.sections.length > 0);
  assert.equal(searchManual("xyzzy-bestaat-niet", MANUAL).length, 0);
  assert.ok(searchManual("HERINNERINGSMAIL", MANUAL).some((c) => c.id === "mijn-werk"));
});

test("buildManual: aanpassingen, verbergen, toevoegen", () => {
  assert.equal(defaultSectionKey("acties", "Correctie of corrigerende maatregel?"), "acties:correctie-of-corrigerende-maatregel");
  const plain = buildManual(parseManualEdits(null));
  assert.equal(plain.length, MANUAL.length);
  assert.ok(plain.every((c) => !c.edited && c.sections.every((s) => !s.edited && !s.custom)));

  const key = defaultSectionKey("start", "Wat is het IMS?");
  const hiddenKey = defaultSectionKey("start", "Voor wie?");
  const edits = parseManualEdits(
    JSON.stringify({
      sections: { [key]: { title: "Wat is dit?", text: "Eigen uitleg" } },
      hidden: [hiddenKey],
      added: [
        { id: "a1", chapterId: "start", title: "Contact", text: "Bel QHSE" },
        { id: "a2", chapterId: "h-1", title: "Stap 1", text: "Doe dit" },
        { id: "a3", chapterId: "bestaat-niet", title: "Weg", text: "x" },
      ],
      chapters: { start: { title: "Welkom", summary: "" } },
      addedChapters: [{ id: "h-1", title: "Eigen hoofdstuk", summary: "Van QHSE" }],
    }),
  );
  const m = buildManual(edits);
  const start = m.find((c) => c.id === "start")!;
  assert.equal(start.title, "Welkom");
  assert.equal(start.summary, "");
  assert.equal(start.sections[0].title, "Wat is dit?");
  assert.equal(start.sections[0].text, "Eigen uitleg");
  assert.equal(start.sections[0].edited, true);
  assert.ok(start.sections.find((s) => s.title === "Hoe het samenhangt")?.links?.length, "links van de standaard blijven");
  assert.ok(!start.sections.some((s) => s.key === hiddenKey));
  assert.equal(start.sections.at(-1)!.key, addedSectionKey("a1"));
  assert.equal(start.sections.at(-1)!.custom, true);
  const own = m.find((c) => c.id === "h-1")!;
  assert.equal(own.custom, true);
  assert.deepEqual(
    own.sections.map((s) => s.title),
    ["Stap 1"],
  );
  assert.ok(!m.some((c) => c.sections.some((s) => s.title === "Weg")));
  // QHSE ziet verborgen onderdelen nog (om terug te zetten)
  assert.ok(
    buildManual(edits, { includeHidden: true })
      .find((c) => c.id === "start")!
      .sections.some((s) => s.key === hiddenKey && s.hidden),
  );
  // zoeken werkt op de aangepaste tekst
  assert.ok(searchManual("eigen uitleg", m).some((c) => c.id === "start"));
  assert.equal(defaultSection(key)?.title, "Wat is het IMS?");
  assert.equal(defaultSection("x:a1"), undefined);
  assert.deepEqual(parseManualEdits("kapot").added, []);
});

test("handleiding: elke screenshot bestaat en hoort bij een onderdeel, met bijschrift en alt-tekst", () => {
  const keys = new Set(MANUAL.flatMap((c) => c.sections.map((s) => defaultSectionKey(c.id, s.title))));
  for (const [key, images] of Object.entries(MANUAL_IMAGES)) {
    assert.ok(keys.has(key), `${key} hoort bij geen onderdeel (titel gewijzigd?)`);
    for (const im of images) {
      assert.ok(existsSync(join("public", im.src)), `${im.src} ontbreekt`);
      assert.ok(im.alt && im.caption, `${im.src}: alt-tekst en bijschrift`);
    }
  }
  const shown = buildManual(parseManualEdits(null)).flatMap((c) => c.sections);
  assert.ok(shown.filter((s) => s.images?.length).length >= 20, "de meeste onderdelen hebben een afbeelding");
});
