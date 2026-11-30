import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProcessSnapshot, nextProcessVersion, parseSnapshot, snapshotSteps } from "@/lib/process-version";

test("versienummers: eerste vrijgave 1.0, kleine wijziging +0.1, grote wijziging volgende hele versie", () => {
  assert.equal(nextProcessVersion(null, "minor"), "1.0");
  assert.equal(nextProcessVersion(null, "major"), "1.0");
  assert.equal(nextProcessVersion("1.0", "minor"), "1.1");
  assert.equal(nextProcessVersion("1.9", "minor"), "1.10");
  assert.equal(nextProcessVersion("1.4", "major"), "2.0");
  assert.equal(nextProcessVersion("onzin", "minor"), "1.0");
});

test("momentopname: gegevens, stappen, RACI en schema; terug te lezen in de vorm van de pagina", () => {
  const snap = buildProcessSnapshot({
    name: "Afwijkingen",
    code: "P-01",
    purpose: "Doel",
    description: null,
    input: "Melding",
    output: null,
    owner: { name: "QHSE" },
    discipline: null,
    steps: [
      {
        id: "s1",
        name: "Melden",
        type: "ACTIVITY",
        description: "Melden in het IMS",
        term: "Direct",
        imsLink: "/meldingen",
        raci: [
          { type: "A", note: null, jobFunction: { name: "Leidinggevende" }, user: null },
          { type: "R", note: "bij een audit", jobFunction: null, user: { name: "Auditor X" } },
        ],
        transitionsOut: [{ toStepId: "s2", label: null }],
        documents: [{ id: "d1", title: "Procedure" }],
        requirements: [{ id: "q1", normId: "n1", clause: "10.2", title: "Afwijkingen", norm: { code: "ISO 9001" } }],
      },
      { id: "s2", name: "Klaar", type: "END", description: null, term: null, imsLink: null, raci: [], transitionsOut: [], documents: [], requirements: [] },
    ],
  });
  assert.equal(snap.owner, "QHSE");
  assert.deepEqual(snap.steps[0].raci, [
    { type: "A", name: "Leidinggevende", note: null },
    { type: "R", name: "Auditor X", note: "bij een audit" },
  ]);
  const back = parseSnapshot(JSON.parse(JSON.stringify(snap)))!;
  const steps = snapshotSteps(back);
  assert.equal(steps[0].raci[1].jobFunction.name, "Auditor X");
  assert.equal(steps[0].transitionsOut[0].toStepId, "s2");
  assert.equal(steps[0].requirements[0].norm.code, "ISO 9001");
  assert.equal(steps[1].type, "END");
  assert.equal(parseSnapshot({ foo: 1 }), null);
  assert.equal(parseSnapshot(null), null);
});
