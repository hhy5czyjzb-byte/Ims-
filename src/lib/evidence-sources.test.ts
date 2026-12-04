import { test } from "node:test";
import assert from "node:assert/strict";
import {
  checkEvidenceLink,
  EVIDENCE_MODULES,
  evidenceHref,
  isExternalHref,
  leavesForClauses,
  SUGGESTED_SOURCES,
  sortLinkedRequirements,
} from "./evidence-sources";

test("checkEvidenceLink: pad in het IMS of webadres", () => {
  assert.deepEqual(checkEvidenceLink(""), { link: null });
  assert.deepEqual(checkEvidenceLink("  /leveranciers  "), { link: "/leveranciers" });
  assert.deepEqual(checkEvidenceLink("https://rouwmaat.sharepoint.com/sites/x"), { link: "https://rouwmaat.sharepoint.com/sites/x" });
  assert.ok("error" in checkEvidenceLink("//evil.example"));
  assert.ok("error" in checkEvidenceLink("javascript:alert(1)"));
  assert.ok("error" in checkEvidenceLink("leveranciers"));
});

test("evidenceHref: eigen link gaat voor, anders het onderdeel", () => {
  assert.equal(evidenceHref({ link: "/wetgeving/vestigingen", moduleKey: "wetgeving" }), "/wetgeving/vestigingen");
  assert.equal(evidenceHref({ link: null, moduleKey: "leveranciers" }), "/leveranciers");
  assert.equal(evidenceHref({ link: null, moduleKey: null }), null);
  assert.equal(isExternalHref("https://x.nl"), true);
  assert.equal(isExternalHref("/acties"), false);
  assert.ok(!EVIDENCE_MODULES.some((m) => m.value === "normen" || m.value === "dashboard"));
});

test("leavesForClauses: alleen blad-eisen, ook onder een hoofdstuk", () => {
  const reqs = [
    { id: "a", clause: "9.1", normCode: "ISO 14001", isLeaf: false },
    { id: "b", clause: "9.1.1", normCode: "ISO 14001", isLeaf: true },
    { id: "c", clause: "9.1.2", normCode: "ISO 14001", isLeaf: true },
    { id: "d", clause: "9.10", normCode: "ISO 14001", isLeaf: true },
    { id: "e", clause: "9.1.2", normCode: "ISO 9001", isLeaf: true },
  ];
  assert.deepEqual(leavesForClauses(reqs, [{ norm: "ISO 14001", clause: "9.1" }]).sort(), ["b", "c"]);
  assert.deepEqual(leavesForClauses(reqs, [{ norm: "ISO 14001", clause: "9.1.2" }]), ["c"]);
  assert.deepEqual(leavesForClauses(reqs, [{ norm: "SCL", clause: "1" }]), []);
});

test("voorstel: elk onderdeel bestaat en namen zijn uniek", () => {
  const keys = new Set(EVIDENCE_MODULES.map((m) => m.value));
  for (const s of SUGGESTED_SOURCES) assert.ok(keys.has(s.moduleKey), s.name);
  assert.equal(new Set(SUGGESTED_SOURCES.map((s) => s.name)).size, SUGGESTED_SOURCES.length);
});

test("sortLinkedRequirements: per norm, dan paragraaf (4.9 vóór 4.10)", () => {
  const r = sortLinkedRequirements([
    { clause: "4.10", norm: { code: "ISO 9001" } },
    { clause: "4.9", norm: { code: "ISO 9001" } },
    { clause: "1.1", norm: { code: "ISO 14001" } },
  ]);
  assert.deepEqual(
    r.map((x) => `${x.norm.code} ${x.clause}`),
    ["ISO 14001 1.1", "ISO 9001 4.9", "ISO 9001 4.10"],
  );
});

test("defaultSourceName: naam uit het voorstel, anders het label van het onderdeel", async () => {
  const { defaultSourceName } = await import("./evidence-sources");
  assert.equal(defaultSourceName("context"), "Context- en stakeholderanalyse");
  assert.equal(defaultSourceName("co2"), "CO2-prestatieladder");
});
