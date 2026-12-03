import { test } from "node:test";
import assert from "node:assert/strict";
import { auditorChecks, personNames, samePerson, type AuditorCheckInput } from "./auditor-checks";

const base: AuditorCheckInput = {
  type: "INTERNAL",
  auditor: "Anna de Vries",
  auditee: "Bert Bos (uitvoerder)",
  title: "AUD-27-03 – Interne audit P2: Beton",
  scope: null,
  normCodes: ["ISO 9001", "VCA**"],
  programCodes: ["P2"],
  team: {
    columns: ["ISO 9001", "ISO 14001", "VCA"],
    rows: [
      { name: "Anna de Vries", skills: ["ISO 9001", "VCA"] },
      { name: "Kees Kok", skills: ["ISO 9001"] },
    ],
  },
  qhseNames: ["Eva Smit"],
};

test("namen splitsen en vergelijken", () => {
  assert.deepEqual(personNames("Anna de Vries / Kees Kok en Piet (extern)"), ["Anna de Vries", "Kees Kok", "Piet"]);
  assert.equal(samePerson("Anna Vries", "anna de vries"), true);
  assert.equal(samePerson("Anna", "Anna de Vries"), false);
});

test("geen meldingen bij een onafhankelijke, competente auditor", () => {
  assert.deepEqual(auditorChecks(base), []);
});

test("eigen werk, QHSE op het systeem en competentie", () => {
  assert.match(auditorChecks({ ...base, auditee: "Anna de Vries, Bert Bos" })[0].text, /eigen werk/);
  const sys = auditorChecks({ ...base, auditor: "Eva Smit", programCodes: ["S"], team: { columns: [], rows: [] } });
  assert.equal(sys.length, 1);
  assert.match(sys[0].text, /beheert het managementsysteem/);
  const comp = auditorChecks({ ...base, auditor: "Kees Kok" });
  assert.equal(comp.length, 1);
  assert.match(comp[0].text, /niet competent voor VCA\*\*/);
  assert.match(auditorChecks({ ...base, auditor: "Onbekend Persoon" })[0].text, /niet in het auditteam/);
  assert.deepEqual(auditorChecks({ ...base, type: "EXTERNAL", auditee: "Anna de Vries" }), []);
});
