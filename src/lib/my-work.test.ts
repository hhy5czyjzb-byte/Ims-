import { test } from "node:test";
import assert from "node:assert/strict";
import { dueBand, dueText, mailItems, namedIn, sortWork, workSummary, type WorkItem } from "./my-work";

const today = new Date(2026, 11, 3, 10, 0); // do 3 december 2026, 10:00
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
const item = (code: string, due: Date | null, flag?: string): WorkItem => ({ kind: "action", id: code, code, title: code, href: "/", due, todo: "", flag });

test("dueBand: te laat, deze week, binnen een maand, later, geen datum", () => {
  assert.equal(dueBand(d(2026, 12, 2), today), "overdue");
  assert.equal(dueBand(d(2026, 12, 3), today), "week"); // vandaag is niet te laat
  assert.equal(dueBand(d(2026, 12, 10), today), "week");
  assert.equal(dueBand(d(2026, 12, 11), today), "month");
  assert.equal(dueBand(d(2027, 1, 2), today), "month");
  assert.equal(dueBand(d(2027, 1, 3), today), "later");
  assert.equal(dueBand(null, today), "none");
});

test("dueText", () => {
  assert.equal(dueText(d(2026, 12, 3), today), "vandaag");
  assert.equal(dueText(d(2026, 12, 2), today), "1 dag te laat");
  assert.equal(dueText(d(2026, 11, 23), today), "10 dagen te laat");
  assert.equal(dueText(d(2026, 12, 4), today), "morgen");
  assert.equal(dueText(d(2026, 12, 8), today), "over 5 dagen");
  assert.equal(dueText(null, today), "");
});

test("sortWork: vroegste datum eerst, zonder datum achteraan, dan op code", () => {
  const sorted = sortWork([item("#10", null), item("#2", d(2026, 12, 20)), item("#9", d(2026, 11, 1)), item("#1", null)]);
  assert.deepEqual(
    sorted.map((i) => i.code),
    ["#9", "#2", "#1", "#10"],
  );
});

test("workSummary en mailItems", () => {
  const items = [
    item("a", d(2026, 11, 1)),
    item("b", d(2026, 12, 15)),
    item("c", d(2026, 12, 18)),
    item("d", d(2027, 3, 1)),
    item("e", null, "Open melding"),
    item("f", null),
  ];
  const s = workSummary(items, today);
  assert.deepEqual([s.overdue, s.week, s.month, s.later, s.none, s.total, s.flagged], [1, 0, 2, 1, 2, 6, 1]);
  // te laat + t/m 14 dagen (17 december) + zonder datum met aandachtspunt
  assert.deepEqual(
    mailItems(items, today).map((i) => i.code),
    ["a", "b", "e"],
  );
  assert.deepEqual(
    mailItems(items, today, 15).map((i) => i.code),
    ["a", "b", "c", "e"],
  );
});

test("namedIn: naam in een tekstveld met meerdere namen", () => {
  assert.equal(namedIn("Jan Jansen", "Jan Jansen"), true);
  assert.equal(namedIn("Piet Pieters, Jan Jansen (QHSE)", "Jan Jansen"), true);
  assert.equal(namedIn("Piet Pieters en Jan van der Jansen", "Jan Jansen"), true); // voor- en achternaam
  assert.equal(namedIn("Normec NCK", "Jan Jansen"), false);
  assert.equal(namedIn("QHSE", "Jan Jansen"), false);
  assert.equal(namedIn(null, "Jan Jansen"), false);
  assert.equal(namedIn("Jan Jansen", null), false);
});
