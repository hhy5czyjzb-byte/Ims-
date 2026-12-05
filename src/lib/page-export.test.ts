import { test } from "node:test";
import assert from "node:assert/strict";
import { blocksToSheets, mergeSplitTables, type ExportBlock } from "./page-export";

type T = Extract<ExportBlock, { kind: "table" }>;
const head = ["Nr.", "Vraag"];
const part = (caption: string, ...rows: string[][]): T => ({ kind: "table", title: "Vragenlijst", rows: [head, ...rows], headerRows: 1, caption });

test("mergeSplitTables: delen van één tabel worden één tabel met de kopjes als tussenregel", () => {
  const merged = mergeSplitTables([part("Leiderschap", ["5.1", "a"]), part("Planning", ["6.1", "b"], ["6.2", "c"])]);
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].rows, [head, ["Leiderschap"], ["5.1", "a"], ["Planning"], ["6.1", "b"], ["6.2", "c"]]);
  assert.equal("merged" in merged[0], false);
});

test("mergeSplitTables: andere naam, andere kopregel of geen naam blijft apart", () => {
  const other: T = { kind: "table", title: "Checklist", rows: [head, ["1", "x"]], headerRows: 1 };
  const otherHead: T = {
    ...part("B", ["1", "y"]),
    rows: [
      ["Par.", "Eis"],
      ["1", "y"],
    ],
  };
  const untitled: T = { kind: "table", rows: [head, ["1", "z"]], headerRows: 1 };
  assert.equal(mergeSplitTables([part("A", ["1", "a"]), other, otherHead, untitled, { ...untitled }]).length, 5);
  // Eén deel alleen blijft ongewijzigd (geen tussenregel).
  assert.deepEqual(mergeSplitTables([part("A", ["1", "a"])])[0].rows, [head, ["1", "a"]]);
});

test("blocksToSheets: de vragenlijst per kopje wordt één tabblad", () => {
  const sheets = blocksToSheets("Audit", "", [part("A", ["1", "a"]), { kind: "text", text: "x" }, part("B", ["2", "b"])]);
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, "Vragenlijst");
  assert.equal(sheets[0].tables[0].rows.length, 5);
});
