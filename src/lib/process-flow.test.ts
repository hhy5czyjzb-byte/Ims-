import { test } from "node:test";
import assert from "node:assert/strict";
import { coreTerm, layoutFlow, mainPath, processProblems, stepProblems, wrapText, type FlowStep, type FlowTransition } from "@/lib/process-flow";

const raci = (...letters: ("R" | "A" | "C" | "I")[]) => letters.map((type) => ({ type }));
const step = (id: string, type: FlowStep["type"] = "ACTIVITY", r = raci("R", "A")): FlowStep => ({ id, name: `Stap ${id}`, type, raci: r });
const tr = (fromStepId: string, toStepId: string, label?: string): FlowTransition => ({ fromStepId, toStepId, label });

test("controles: precies één A, minstens één R", () => {
  assert.deepEqual(stepProblems(step("1"), [tr("1", "2")]), []);
  assert.match(stepProblems(step("1", "ACTIVITY", raci("R")), [tr("1", "2")])[0], /geen A/);
  assert.match(stepProblems(step("1", "ACTIVITY", raci("R", "A", "A")), [tr("1", "2")])[0], /2× A/);
  assert.match(stepProblems(step("1", "ACTIVITY", raci("A", "C")), [tr("1", "2")])[0], /geen R/);
});

test("controles: beslissing ≥ 2 overgangen met label, einde zonder uitgang, activiteit met uitgang", () => {
  assert.match(stepProblems(step("3", "DECISION"), [tr("3", "4", "Ja")])[0], /minstens twee/);
  assert.match(stepProblems(step("3", "DECISION"), [tr("3", "4", "Ja"), tr("3", "5")])[0], /label/);
  assert.deepEqual(stepProblems(step("3", "DECISION"), [tr("3", "4", "Ja"), tr("3", "5", "Nee")]), []);
  assert.match(stepProblems(step("9", "END"), [tr("9", "1")])[0], /einde/);
  assert.deepEqual(stepProblems(step("9", "END"), []), []);
  assert.match(stepProblems(step("4"), [])[0], /geen uitgaande overgang/);
  const all = processProblems([step("1"), step("2", "ACTIVITY", raci("R"))], [tr("1", "2")]);
  assert.equal(all.length, 2);
  assert.match(all[0], /^Stap 2 \(Stap 2\) heeft geen A/);
  assert.match(all[1], /^Stap 2 .*geen uitgaande overgang/);
});

test("tekst afbreken zonder af te kappen, kerntermijn = eerste regel", () => {
  assert.deepEqual(wrapText("Afsluiten en terugkoppelen aan melder", 15), ["Afsluiten en", "terugkoppelen", "aan melder"]);
  assert.deepEqual(wrapText("", 10), [""]);
  assert.equal(coreTerm("\nMajor: binnen 2 weken\nMinor: 4 weken"), "Major: binnen 2 weken");
  assert.equal(coreTerm(null), null);
  assert.equal(coreTerm("Samen met de analyse:\nMajor: 2 weken\nMinor: 4 weken"), "Samen met de analyse: Major: 2 weken");
});

// Het voorbeeld: 1 → 2 → 3?; 2 → 2a (Meldplicht) → 3; 3 Nee → 3a (einde); 3 Ja → 4 → 5 → 6?; 6 Nee → 4 (terug); 6 Ja → 7 (einde)
const steps: FlowStep[] = [
  step("1"),
  step("2"),
  step("2a"),
  step("3", "DECISION"),
  step("3a", "END"),
  step("4"),
  step("5"),
  step("6", "DECISION"),
  step("7", "END"),
];
const transitions: FlowTransition[] = [
  tr("1", "2"),
  tr("2", "3"),
  tr("2", "2a", "Meldplicht"),
  tr("2a", "3"),
  tr("3", "4", "Ja"),
  tr("3", "3a", "Nee"),
  tr("4", "5"),
  tr("5", "6"),
  tr("6", "7", "Ja"),
  tr("6", "4", "Nee"),
];

test("hoofdlijn: overgang zonder label, anders Ja", () => {
  assert.deepEqual([...mainPath(steps, transitions)], ["1", "2", "3", "4", "5", "6", "7"]);
});

test("opmaak: zijtakken rechts, terugloop links langs de zijkant, alles binnen de tekening", () => {
  const l = layoutFlow(steps, transitions);
  const node = (id: string) => l.nodes.find((n) => n.id === id)!;
  assert.equal(node("2a").column, 1);
  assert.equal(node("3a").column, 1);
  assert.equal(node("4").column, 0);
  assert.ok(node("2a").x > node("2").x);
  // Stappen staan onder elkaar in de volgorde van het proces.
  for (let i = 1; i < l.nodes.length; i++) assert.ok(l.nodes[i].y >= l.nodes[i - 1].y + l.nodes[i - 1].h);
  const back = l.edges.find((e) => e.from === "6" && e.to === "4")!;
  assert.equal(back.back, true);
  assert.ok(
    back.points.some(([x]) => x < node("4").x),
    "terugloop loopt links langs de hoofdlijn",
  );
  assert.equal(back.label, "Nee");
  // Elke overgang begint bij de bronstap en eindigt bij de doelstap; niets valt buiten de tekening.
  for (const e of l.edges) {
    const [sx, sy] = e.points[0];
    const [ex, ey] = e.points[e.points.length - 1];
    const a = node(e.from);
    const b = node(e.to);
    assert.ok(sx >= a.x && sx <= a.x + a.w && sy >= a.y && sy <= a.y + a.h, `start ${e.from}→${e.to}`);
    assert.ok(ex >= b.x && ex <= b.x + b.w && ey >= b.y && ey <= b.y + b.h, `einde ${e.from}→${e.to}`);
    for (const [x, y] of e.points) assert.ok(x >= 0 && x <= l.width && y >= 0 && y <= l.height);
  }
  assert.equal(l.edges.length, transitions.length);
});

test("opmaak: onbekende of naar zichzelf wijzende overgangen worden genegeerd", () => {
  const l = layoutFlow([step("1"), step("2", "END")], [tr("1", "2"), tr("1", "1"), tr("1", "x")]);
  assert.equal(l.edges.length, 1);
  assert.equal(layoutFlow([], []).nodes.length, 0);
});
