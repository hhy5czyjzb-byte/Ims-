import { test } from "node:test";
import assert from "node:assert/strict";
import { normKeys, yearCounts, type YcAudit, type YcItem } from "./program-year-counts";

const items: YcItem[] = [
  { id: "S", group: "A", kind: "INTERNAL", norms: "ISO 9001, ISO 14001", marks: [{ year: 2026, quarter: 2 }], codes: ["AUD-25-01"] },
  { id: "P2", group: "A", kind: "INTERNAL", norms: "ISO 9001, ISO 14001, VCA**", marks: [], codes: ["AUD-25-04"] },
  { id: "B1", group: "B", kind: "INTERNAL", norms: "BRL SVMS-007", marks: [], codes: [] },
  { id: "E1", group: "C", kind: "EXTERNAL", norms: "ISO 9001", marks: [], codes: [] },
];
const a = (id: string, code: string | null, year: number, extra: Partial<YcAudit> = {}): YcAudit => ({
  id,
  code,
  type: "INTERNAL",
  status: "COMPLETED",
  quarter: { year, quarter: 2 },
  normCodes: [],
  itemIds: [],
  ...extra,
});

test("normKeys", () => {
  assert.deepEqual(normKeys("BRL SVMS-007"), ["007", "svms"]);
  assert.deepEqual(normKeys("VCA**").sort(), ["vca"]);
});

test("uitgevoerde audits tellen mee via koppeling, auditnummer of normen", () => {
  const audits = [
    a("1", "AUD-25-01", 2025), // via 'laatst uitgevoerd' van S
    a("4", "AUD-25-04", 2025), // via een onderdeel van P2
    a("8", "AUD-25-08", 2025, { normCodes: ["VCA**"] }), // via de normen → blok A
    a("9", "AUD-25-09", 2025, { normCodes: ["BRL SVMS-007"] }), // → blok B
    a("x", null, 2025, { type: "EXTERNAL", normCodes: ["ISO 9001"], itemIds: ["E1"] }),
    a("c", "AUD-25-10", 2025, { status: "CANCELLED", normCodes: ["ISO 9001"] }),
    a("p", "AUD-26-03", 2026, { status: "PLANNED", normCodes: ["ISO 14001"] }), // vervangt de P van 2026
  ];
  const r = yearCounts(items, audits, [2025, 2026]);
  assert.deepEqual(r, [
    {
      group: "A",
      counts: [
        { total: 3, done: 3 },
        { total: 1, done: 0 },
      ],
    },
    {
      group: "B",
      counts: [
        { total: 1, done: 1 },
        { total: 0, done: 0 },
      ],
    },
    {
      group: "C",
      counts: [
        { total: 1, done: 1 },
        { total: 0, done: 0 },
      ],
    },
  ]);
});
