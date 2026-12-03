import { test } from "node:test";
import assert from "node:assert/strict";
import { buildReminderMail, isoWeek, isRealAddress, mayReceive, parseReminderSettings, reminderCounts } from "./reminder-mail";
import type { WorkItem } from "./my-work";

const today = new Date(2026, 11, 3, 10, 0);
const d = (y: number, m: number, day: number) => new Date(y, m - 1, day);
const item = (code: string, due: Date | null, extra: Partial<WorkItem> = {}): WorkItem => ({
  kind: "action",
  id: code,
  code,
  title: `Titel ${code}`,
  href: `/acties/${code}`,
  due,
  todo: "Uitvoeren",
  ...extra,
});

test("instellingen: standaard uit, met overzicht voor QHSE", () => {
  assert.deepEqual(parseReminderSettings(null), { enabled: false, qhseOverview: true });
  assert.deepEqual(parseReminderSettings('{"enabled":true}'), { enabled: true, qhseOverview: true });
  assert.deepEqual(parseReminderSettings("kapot"), { enabled: false, qhseOverview: true });
});

test("isoWeek", () => {
  assert.equal(isoWeek(d(2026, 12, 3)), "2026-W49");
  assert.equal(isoWeek(d(2026, 11, 30)), "2026-W49"); // maandag
  assert.equal(isoWeek(d(2026, 12, 6)), "2026-W49"); // zondag
  assert.equal(isoWeek(d(2027, 1, 1)), "2026-W53");
  assert.equal(isoWeek(d(2027, 1, 4)), "2027-W01");
});

test("wie krijgt de mail", () => {
  const u = { id: "1", name: "Jan Jansen", email: "jan@rouwmaat.nl", role: "MIDDENKADER", active: true, weeklyMail: true };
  assert.equal(mayReceive(u), true);
  assert.equal(mayReceive({ ...u, weeklyMail: false }), false);
  assert.equal(mayReceive({ ...u, active: false }), false);
  assert.equal(mayReceive({ ...u, role: "AUDITOR" }), false);
  assert.equal(mayReceive({ ...u, email: "test.qhse@ims.local" }), false);
  assert.equal(isRealAddress("lokaal@ims.local"), false);
  assert.equal(isRealAddress("geen-adres"), false);
  assert.equal(isRealAddress("beheer@test.local"), false);
  assert.equal(isRealAddress("iemand@example.com"), false);
});

test("buildReminderMail: te laat, binnenkort, open zonder datum; tekst en HTML veilig", () => {
  const items = [
    item("#1", d(2026, 11, 20)),
    item("#2", d(2026, 12, 10), { title: "Meten <script>alert(1)</script> & noteren" }),
    item("M-004", null, { kind: "report", flag: "Open melding", todo: "Behandelen" }),
    item("#3", d(2027, 2, 1)), // te ver weg: niet in de mail
  ];
  assert.deepEqual(reminderCounts(items, today), { overdue: 1, soon: 1, flagged: 1 });
  const m = buildReminderMail({ name: "Jan Jansen", items, today, baseUrl: "https://ims.example.nl/" });
  assert.equal(m.count, 3);
  assert.equal(m.subject, "IMS – 1 te laat, 1 binnenkort, 1 open");
  assert.match(m.text, /^Goedemorgen Jan,/);
  assert.match(m.text, /Te laat \(1\)\n- #1 Titel #1 — Uitvoeren, 20-11-2026 \(13 dagen te laat\)/);
  assert.match(m.text, /Open zonder datum \(1\)\n- M-004 .*Open melding/);
  assert.doesNotMatch(m.text, /#3/);
  assert.match(m.text, /https:\/\/ims\.example\.nl\/mijn-werk/);
  assert.match(m.html, /href="https:\/\/ims\.example\.nl\/acties\/#1"/);
  assert.doesNotMatch(m.html, /<script>/);
  assert.match(m.html, /Meten &lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; noteren/);
  assert.doesNotMatch(m.html, /Overzicht per persoon/);
});

test("buildReminderMail: overzicht per persoon voor QHSE, en niets open", () => {
  const m = buildReminderMail({
    name: "Q",
    items: [],
    today,
    baseUrl: "https://x.nl",
    overview: [
      { name: "Piet", overdue: 2, soon: 1 },
      { name: "Leeg", overdue: 0, soon: 0 },
    ],
  });
  assert.equal(m.count, 0);
  assert.equal(m.subject, "IMS – jouw overzicht van deze week");
  assert.match(m.html, /Overzicht per persoon \(QHSE\)/);
  assert.match(m.text, /- Piet: 2 te laat, 1 binnenkort/);
  assert.doesNotMatch(m.text, /Leeg/);
});
