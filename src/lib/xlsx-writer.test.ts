import { test } from "node:test";
import assert from "node:assert/strict";
import JSZip from "jszip";
import readXlsxFile from "read-excel-file/node";
import { buildXlsx, cellNumber, colName, headerInfo, sheetName } from "@/lib/xlsx-writer";

test("hulpfuncties: kolomnamen, getallen in NL-notatie, tabbladnamen", () => {
  assert.deepEqual([colName(0), colName(25), colName(26), colName(701)], ["A", "Z", "AA", "ZZ"]);
  assert.equal(cellNumber("5.723,9"), 5723.9);
  assert.equal(cellNumber("-12"), -12);
  assert.equal(cellNumber("1.234"), 1234);
  assert.equal(cellNumber("12,5 %"), null);
  assert.equal(cellNumber("W001"), null);
  assert.equal(cellNumber("31-12-2025"), null);
  assert.equal(cellNumber("007"), null);
  const used = new Set<string>();
  assert.equal(sheetName("Scope 1: brandstof/diesel", used), "Scope 1  brandstof diesel".replace(/\s+/g, " "));
  assert.equal(sheetName("Scope 1: brandstof/diesel", used), "Scope 1 brandstof diesel 2");
  assert.equal(sheetName("x".repeat(40), used).length, 31);
});

test("headerInfo: regels voor de koptekst zonder bedrijfsnaam", () => {
  assert.deepEqual(headerInfo("Rouwmaat Groep · Integraal managementsysteem · uitgedraaid op 03-12-2026 11:49 door Test"), [
    "Integraal managementsysteem",
    "Uitgedraaid op 03-12-2026 11:49 door Test",
  ]);
  assert.deepEqual(headerInfo(undefined), []);
});

test("buildXlsx: leesbare werkmap met logo, titel, kopregel en getallen", async () => {
  // Kleinste geldige PNG-kop is genoeg voor de verpakking (inhoud wordt niet gecontroleerd).
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const bytes = await buildXlsx(
    [
      {
        name: "Emissie-inventaris",
        title: "CO2-prestatieladder – Emissie-inventaris",
        subtitle: "Rouwmaat Groep · uitgedraaid op 28-11-2026",
        tables: [
          {
            rows: [
              ["Emissiestroom", "Aantal", "Eenheid"],
              ["Diesel", "1.556.387,6", "liter"],
              ["Aardgas & <test>", "47.625,7", "m3"],
            ],
            headerRows: 1,
          },
        ],
      },
      { name: "Leeg", title: "Zonder tabel", tables: [], notes: ["Alleen tekst"] },
    ],
    { png, width: 1560, height: 348 },
  );
  const zip = await JSZip.loadAsync(bytes);
  assert.ok(zip.file("xl/media/logo.png"));
  assert.ok(zip.file("xl/drawings/drawing1.xml"));
  // Logo en datum/gebruiker in de koptekst bij afdrukken; afdrukbereik vanaf de titel (rij 5), kopregel herhaald.
  const sheet1 = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  assert.match(sheet1, /<oddHeader>&amp;L&amp;G&amp;R&amp;8&amp;K666666Uitgedraaid op 28-11-2026<\/oddHeader>/);
  assert.match(sheet1, /<legacyDrawingHF r:id="rId2"\/>/);
  assert.ok(zip.file("xl/drawings/vmlDrawingHF1.vml"));
  const workbook = await zip.file("xl/workbook.xml")!.async("string");
  assert.match(workbook, /_xlnm.Print_Area" localSheetId="0">'Emissie-inventaris'!\$A\$5:\$C\$9</);
  assert.match(workbook, /_xlnm.Print_Titles" localSheetId="0">'Emissie-inventaris'!\$7:\$7</);
  const book = (await readXlsxFile(Buffer.from(bytes))) as unknown as { sheet: string; data: unknown[][] }[];
  assert.deepEqual(
    book.map((s) => s.sheet),
    ["Emissie-inventaris", "Leeg"],
  );
  const flat = book[0].data.map((r) => r.filter((v) => v !== null));
  assert.deepEqual(
    flat.filter((r) => r.length),
    [
      ["Rouwmaat Groep · uitgedraaid op 28-11-2026"],
      ["CO2-prestatieladder – Emissie-inventaris"],
      ["Emissiestroom", "Aantal", "Eenheid"],
      ["Diesel", 1556387.6, "liter"],
      ["Aardgas & <test>", 47625.7, "m3"],
    ],
  );
  assert.ok(book[1].data.some((r) => r.includes("Alleen tekst")));
});

test("buildXlsx: formules met rijverwijzingen, opmaak en autofilter", async () => {
  const bytes = await buildXlsx([
    {
      name: "Regels",
      title: "Berekening",
      tables: [
        {
          rows: [
            ["Hoeveelheid", "Factor", "Uitstoot"],
            [
              { v: 10, s: "num" },
              { v: 2.5, s: "factor" },
              { f: "A{r}*B{r}", v: 25, s: "dec2" },
            ],
            [
              { v: 4, s: "num" },
              { v: 0.5, s: "factor" },
              { f: "A{r}*B{r}", v: 2, s: "dec2" },
            ],
            ["Totaal", "", { f: "SUBTOTAL(9,C{row:1}:C{row:2})", v: 27, s: "total" }],
          ],
          headerRows: 1,
          autoFilter: true,
        },
      ],
      notes: ["Toelichting"],
    },
  ]);
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("xl/worksheets/sheet1.xml")!.async("string");
  // Titel op rij 1, lege rij 2, kopregel rij 3, regels 4–5, totaal 6.
  assert.match(xml, /<c r="C4" s="\d+"><f>A4\*B4<\/f><v>25<\/v><\/c>/);
  assert.match(xml, /<f>SUBTOTAL\(9,C4:C5\)<\/f>/);
  assert.match(xml, /<autoFilter ref="A3:C6"\/>/);
  assert.match(xml, /<mergeCells count="1">/);
  const book = await zip.file("xl/workbook.xml")!.async("string");
  assert.match(book, /_xlnm\._FilterDatabase" localSheetId="0" hidden="1">'Regels'!\$A\$3:\$C\$6/);
  assert.match(book, /fullCalcOnLoad="1"/);
});

test("toXCell: datums, percentages, getallen en codes; totaalregels", async () => {
  const { toXCell, isTotalRow, registerSheet } = await import("@/lib/xlsx-writer");
  const d = toXCell("31-12-2025") as { v: Date; s: string };
  assert.equal(d.s, "date");
  assert.equal(d.v.toISOString(), "2025-12-31T00:00:00.000Z");
  assert.equal(toXCell("31-02-2025"), "31-02-2025");
  assert.deepEqual(toXCell("12,5 %"), { v: 0.125, s: "pct" });
  assert.equal(toXCell(12), 12);
  assert.equal(toXCell("R01"), "R01");
  assert.equal(toXCell(true), "ja");
  assert.deepEqual(toXCell("5.723,9", true), { v: 5723.9, s: "totalNum" });
  assert.equal(isTotalRow(["", "Totaal", "12"]), true);
  assert.equal(isTotalRow(["Totale uitstoot"]), false);
  const sheet = registerSheet({ name: "Register", title: "Register", subtitle: "x", header: ["Nr", "Datum"], rows: [["W001", "01-02-2026"]] });
  assert.equal(sheet.tables[0].autoFilter, true);
  assert.deepEqual((sheet.tables[0].rows[1][1] as { s: string }).s, "date");
});
