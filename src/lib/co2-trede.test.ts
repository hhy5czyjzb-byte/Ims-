import { test } from "node:test";
import assert from "node:assert/strict";
import { co2Trede, co2TredeReason, isCo2ProjectRequirement } from "./co2-trede";

test("co2Trede: trede uit het nummer van deel 2", () => {
  assert.equal(co2Trede("1.A.1"), 1);
  assert.equal(co2Trede("2.B.3-1b"), 2);
  assert.equal(co2Trede("3.c.1-P"), 3);
  assert.equal(co2Trede("4.1"), null);
  assert.equal(co2Trede("9.1.2"), null);
  assert.equal(co2Trede("Invalshoek A"), null);
  assert.equal(co2Trede("Deel 2"), null);
});

test("co2TredeReason: alleen boven de gecertificeerde trede", () => {
  assert.equal(co2TredeReason("1.A.1-1"), null);
  assert.equal(co2TredeReason("7.3"), null);
  assert.match(co2TredeReason("2.A.1") ?? "", /trede 2.*trede 1/);
  assert.equal(co2TredeReason("2.A.1", 2), null);
});

test("isCo2ProjectRequirement: deel-eisen Project en eisen over CO2-Prestatieladderprojecten", () => {
  assert.equal(isCo2ProjectRequirement({ clause: "1.A.1-P", title: "De organisatie moet van ieder project" }), true);
  assert.equal(isCo2ProjectRequirement({ clause: "4.3", title: "CO2-Prestatieladderprojecten" }), true);
  assert.equal(isCo2ProjectRequirement({ clause: "1.D.1-1b", title: "Voor ieder CO2-Prestatieladderproject de behoefte" }), true);
  assert.equal(isCo2ProjectRequirement({ clause: "1.B.1-P", title: "Projectplan voor de projecten met gunningvoordeel" }), true);
  assert.equal(isCo2ProjectRequirement({ clause: "1.B.1-3", title: "Een plan van aanpak voor de korte termijn" }), false);
  assert.equal(isCo2ProjectRequirement({ clause: "7.3b", title: "Gepubliceerd op de SKAO-pagina" }), false);
});

test("parseCo2Projects: standaard geen projecten", async () => {
  const { parseCo2Projects } = await import("./co2-projects");
  assert.deepEqual(parseCo2Projects(null), { hasProjects: false });
  assert.deepEqual(parseCo2Projects('{"hasProjects":true}'), { hasProjects: true });
  assert.deepEqual(parseCo2Projects("kapot"), { hasProjects: false });
});
