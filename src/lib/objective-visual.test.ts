import { test } from "node:test";
import assert from "node:assert/strict";
import { elapsedPct, positionPct, quarterTicks, scheduleZone, timelineRange, visualProgress } from "@/lib/objective-visual";
import { matchNorms, numberFromText, objectiveStateFromReviews, reviewProblem } from "@/lib/objectives";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

test("visualProgress: getallen gaan voor, dan de handmatige voortgang, behaald = 100", () => {
  assert.equal(visualProgress({ status: "ON_TRACK", baselineValue: 22.05, targetValue: 17.4, currentValue: "19.725" }, 10), 50);
  assert.equal(visualProgress({ status: "ON_TRACK", baselineValue: null, targetValue: 100, currentValue: null }, 40), 40);
  assert.equal(visualProgress({ status: "ACHIEVED" }, null), 100);
  assert.equal(visualProgress({ status: "NOT_ASSESSED" }, null), null);
  assert.equal(visualProgress({ status: "AT_RISK" }, 140), 100);
});

test("elapsedPct en scheduleZone", () => {
  assert.equal(elapsedPct(d("2027-01-01"), d("2028-01-01"), d("2027-07-02")), 50);
  assert.equal(elapsedPct(d("2027-01-01"), d("2028-01-01"), d("2026-12-01")), 0);
  assert.equal(elapsedPct(d("2027-01-01"), d("2028-01-01"), d("2029-01-01")), 100);
  assert.equal(elapsedPct(d("2027-01-01"), null), null);
  assert.equal(scheduleZone(45, 50), "ahead");
  assert.equal(scheduleZone(30, 50), "behind");
  assert.equal(scheduleZone(10, 50), "far-behind");
});

test("timelineRange, positionPct en quarterTicks", () => {
  const r = timelineRange([{ start: d("2027-01-01"), deadline: d("2028-12-31") }], d("2026-12-04"));
  assert.deepEqual(r, { from: d("2026-01-01"), to: d("2029-01-01") });
  assert.equal(positionPct(d("2020-01-01"), r), 0);
  assert.ok(Math.abs(positionPct(d("2027-07-02"), r) - 50) < 0.1);
  const ticks = quarterTicks(r);
  assert.equal(ticks.length, 12);
  assert.equal(ticks[4].year, 2027);
  assert.equal(ticks[4].quarter, 1);
  assert.ok(Math.abs(ticks.reduce((s, t) => s + t.width, 0) - 100) < 0.001);
});

test("numberFromText negeert jaartallen en wat tussen haakjes staat", () => {
  assert.equal(numberFromText("IF ≤ 3,8 (−15% t.o.v. 2024)"), 3.8);
  assert.equal(numberFromText("42,6% (2026)"), 42.6);
  assert.equal(numberFromText("Processen in Word en Excel (2026)"), null);
  assert.equal(numberFromText("56.474 liter in 2025"), 56474);
  assert.equal(numberFromText(""), null);
  assert.equal(numberFromText("Dossierbeheer nog niet conform PCD 1000"), null);
  assert.equal(numberFromText("≤ 3,5% Rouwmaat, ≤ 8% Mombarg"), 3.5);
  assert.equal(numberFromText("IF 2024 ≈ 4,47"), 4.47);
});

test("matchNorms op code of naam; onbekende namen gemeld", () => {
  const norms = [
    { id: "a", code: "ISO 9001", name: "Kwaliteitsmanagementsystemen" },
    { id: "b", code: "ISO 14001", name: "Milieumanagementsystemen" },
    { id: "c", code: "VCA**", name: "VCA" },
    { id: "d", code: "CO2-prestatieladder", name: "CO2-Prestatieladder (SKAO)" },
  ];
  assert.deepEqual(matchNorms("ISO 9001, VCA; co2-prestatieladder", norms), { ids: ["a", "c", "d"], unknown: [] });
  assert.deepEqual(matchNorms("iso14001; ISO 14001; BRL 9999", norms), { ids: ["b"], unknown: ["BRL 9999"] });
  assert.deepEqual(matchNorms("", norms), { ids: [], unknown: [] });
});

test("objectiveStateFromReviews: de meest recente beoordeling bepaalt de stand", () => {
  const o = { reviewIntervalMonths: 3, startDate: d("2027-01-01"), createdAt: d("2026-12-01") };
  const r = (date: string, status: "ON_TRACK" | "AT_RISK" | "ACHIEVED", currentValue: number | null, created = date) => ({
    date: d(date),
    createdAt: d(created),
    status,
    currentValue,
  });
  assert.deepEqual(objectiveStateFromReviews([], o), { status: "NOT_ASSESSED", lastReviewDate: null, nextReviewDate: d("2027-04-01"), currentValue: null });
  const s = objectiveStateFromReviews([r("2027-03-31", "ON_TRACK", 5), r("2027-06-30", "AT_RISK", null)], o);
  assert.equal(s.status, "AT_RISK");
  assert.deepEqual(s.lastReviewDate, d("2027-06-30"));
  assert.deepEqual(s.nextReviewDate, d("2027-09-30"));
  assert.equal(s.currentValue, 5);
  // zelfde datum: de laatst vastgelegde telt
  assert.equal(objectiveStateFromReviews([r("2027-06-30", "ACHIEVED", 9, "2027-07-02"), r("2027-06-30", "ON_TRACK", 7, "2027-07-01")], o).status, "ACHIEVED");
  assert.equal(objectiveStateFromReviews([r("2027-06-30", "ACHIEVED", 9)], o).nextReviewDate, null);
});

test("reviewProblem: toelichting bij achterstand, geen datum in de toekomst", () => {
  const now = d("2027-05-01");
  assert.equal(reviewProblem({ status: "ON_TRACK", date: d("2027-04-01") }, now), null);
  assert.match(reviewProblem({ status: "OFF_TRACK", date: d("2027-04-01"), explanation: " " }, now) ?? "", /toelichting/);
  assert.match(reviewProblem({ status: "ON_TRACK", date: d("2027-06-01") }, now) ?? "", /toekomst/);
  assert.match(reviewProblem({ status: "NOT_ASSESSED", date: d("2027-04-01") }, now) ?? "", /status/);
});
