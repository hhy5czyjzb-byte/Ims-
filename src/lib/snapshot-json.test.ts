import { test } from "node:test";
import assert from "node:assert/strict";
import { fromSnapshotJson, toSnapshotJson } from "@/lib/snapshot-json";

test("momentopname: datums blijven datums, getallen en teksten ongewijzigd", () => {
  const data = {
    year: 2025,
    range: { start: new Date(Date.UTC(2025, 0, 1)), end: new Date(Date.UTC(2026, 0, 1)) },
    lines: [{ kg: 1.5, name: "Diesel", at: new Date(0) }],
    note: null,
  };
  const back = fromSnapshotJson<typeof data>(toSnapshotJson(data));
  assert.ok(back.range.start instanceof Date);
  assert.equal(back.range.start.toISOString(), "2025-01-01T00:00:00.000Z");
  assert.ok(back.lines[0].at instanceof Date);
  assert.deepEqual({ ...back, range: null, lines: null }, { ...data, range: null, lines: null });
  assert.equal(back.lines[0].kg, 1.5);
});
