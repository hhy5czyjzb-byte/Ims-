import { test } from "node:test";
import assert from "node:assert/strict";
import { columnWidths } from "@/lib/page-docx";

test("columnWidths: lange tekst krijgt meer ruimte, samen precies de paginabreedte", () => {
  const rows = [
    ["Periode", "Hoeveelheid", "Herkomst"],
    ["01-01-2025 – 31-12-2025", "1.083 m3", "CO2-dashboard, tabblad Data scope 1&2, regel 377 · bron: Verbruik energie Nieuwe stroom 2025 Groenlo"],
  ];
  const w = columnWidths(rows, 3, 14_838);
  assert.equal(
    w.reduce((n, x) => n + x, 0),
    14_838,
  );
  assert.ok(w[2] > w[1]);
});
