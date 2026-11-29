import { test } from "node:test";
import assert from "node:assert/strict";
import { dateToInput, emissionSummary, fuelSummary, inputToDate, majorEnergyStreams, parseReportImages, pipeTable, richBlocks } from "@/lib/co2-report";
import { figureSetting, parseReportFigures } from "@/lib/co2-report-photos";

const line = (name: string, quantity: number, unit = "liter", group = "Brandstofverbruik wagenpark") => ({ name, unit, scope: 1, group, quantity, kg: 0 });

test("fuelSummary: totaal, verschillen en grootste stroom zoals in het jaarverslag", () => {
  const years = [
    { year: 2021, lines: [line("Diesel wagenpark", 1_890_000), line("Diesel bedrijfsmiddelen", 32_000)] },
    {
      year: 2024,
      lines: [
        line("Diesel wagenpark", 1_670_000),
        line("Diesel bedrijfsmiddelen", 39_804),
        line("HVO100", 43_897),
        line("Aardgas", 47_000, "m3", "Aardgasverbruik"),
      ],
    },
    { year: 2025, lines: [line("Diesel wagenpark", 1_556_388), line("Diesel bedrijfsmiddelen", 56_474), line("HVO100", 7_915)] },
  ];
  const r = fuelSummary(years, 2025);
  assert.equal(r.carriers[0], "Diesel wagenpark");
  assert.equal(r.perYear.find((p) => p.year === 2024)!.byCarrier.has("Aardgas"), false, "aardgas is geen brandstof in liters");
  assert.match(
    r.sentences[0],
    /^Het totale brandstofgebruik bedraagt in 2025 1\.620\.777 liter\. Ten opzichte van 2024 is het verbruik met circa 7,6% gedaald/,
  );
  assert.match(r.sentences[0], /Ten opzichte van 2021 is sprake van een daling van circa 15,7%/);
  assert.match(r.sentences[1], /diesel wagenpark: 1\.556\.388 liter, goed voor circa 96,0%/);
  assert.ok(r.sentences.some((s) => s.startsWith("Diesel bedrijfsmiddelen: 56.474 liter in 2025 (+41,9%")));
  assert.ok(r.sentences.some((s) => s.startsWith("HVO100: 7.915 liter in 2025 (−82,0%")));
});

test("emissionSummary en pipeTable", () => {
  const s = emissionSummary(
    [
      { year: 2020, kg: 6_759_310, scope1: 0, scope2: 0, bt: 0 },
      { year: 2025, kg: 5_723_950, scope1: 5_426_370, scope2: 293_020, bt: 4_560 },
    ],
    2025,
  );
  assert.match(s[0], /5\.723,95 ton CO2\. Hiervan was 5\.426,37 ton CO2 \(94,8%\)/);
  assert.match(s[1], /afgenomen van 6\.759,31 naar 5\.723,95 ton CO2 \(−15,3%\)/);
  assert.deepEqual(pipeTable("a | b\n\n c|d |e "), [
    ["a", "b"],
    ["c", "d", "e"],
  ]);
});

test("richBlocks: alinea's, koppen, opsomming en tabel met tussenkop", () => {
  const b = richBlocks(
    [
      "## Inleiding",
      "Eerste regel",
      "tweede regel",
      "",
      "Wij doen dit door:",
      "• punt een",
      "  vervolg van punt een",
      "- punt twee",
      "",
      "Naam | Taak | Bewustzijn",
      "---|---|---",
      "Directie |  |",
      "Dave | Leiding | Niveau 4",
      "",
      " | Rouwmaat | De Hamer",
      "Trede | 1 | 1",
    ].join("\n"),
  );
  assert.deepEqual(b[0], { kind: "h", level: 2, text: "Inleiding" });
  assert.deepEqual(b[1], { kind: "p", text: "Eerste regel\ntweede regel" });
  assert.deepEqual(b[3], { kind: "ul", items: ["punt een vervolg van punt een", "punt twee"] });
  assert.equal(b[4].kind, "table");
  if (b[4].kind === "table") {
    assert.deepEqual(b[4].head, ["Naam", "Taak", "Bewustzijn"]);
    assert.equal(b[4].rows.length, 2);
    assert.equal(b[4].rows[0].group, true);
    assert.equal(b[4].rows[1].group, false);
  }
  if (b[5].kind === "table") assert.deepEqual(b[5].head, ["", "Rouwmaat", "De Hamer"]);
});

test("majorEnergyStreams: grootste stromen tot en met 80%", () => {
  const r = majorEnergyStreams([
    { name: "Gas", gj: 1500 },
    { name: "Diesel wagenpark", gj: 55900 },
    { name: "Grijze stroom", gj: 1900 },
    { name: "Teruglevering", gj: -175 },
    { name: "Diesel materieel", gj: 2000 },
  ]);
  assert.deepEqual(
    r.map((x) => x.name),
    ["Diesel wagenpark"],
  );
  assert.equal(
    majorEnergyStreams([
      { name: "a", gj: 50 },
      { name: "b", gj: 30 },
      { name: "c", gj: 20 },
    ]).length,
    2,
  );
});

test("richBlocks: foto op een eigen regel en fotokoppelingen", () => {
  const b = richBlocks("### Maatregel 1\n[foto:maatregel1]\nTekst");
  assert.deepEqual(b[1], { kind: "img", slot: "maatregel1" });
  assert.deepEqual(
    parseReportImages('{"cover":"0d8f1c3e-1111-4222-8333-944455556666","onbekend":"0d8f1c3e-1111-4222-8333-944455556666","statement":"geen-id"}'),
    {
      cover: "0d8f1c3e-1111-4222-8333-944455556666",
    },
  );
});

test("dateToInput / inputToDate: datum van de ondertekening", () => {
  assert.equal(dateToInput("21-10-2026"), "2026-10-21");
  assert.equal(dateToInput("1.3.2026"), "2026-03-01");
  assert.equal(dateToInput("2026-10-21"), "2026-10-21");
  assert.equal(dateToInput("oktober 2026"), "");
  assert.equal(inputToDate("2026-10-21"), "21-10-2026");
  assert.equal(inputToDate(""), "");
});

test("parseReportFigures / figureSetting: grootte, plaats en verbergen van figuren", () => {
  const f = parseReportFigures(
    '{"pdca":{"size":"lg","align":"left","image":"0d8f1c3e-1111-4222-8333-944455556666"},"fuelChart":{"hidden":true,"size":"xl","image":"x"},"onbekend":{"size":"sm"}}',
  );
  assert.deepEqual(f, { pdca: { size: "lg", align: "left", image: "0d8f1c3e-1111-4222-8333-944455556666" }, fuelChart: { hidden: true } });
  assert.deepEqual(figureSetting(f, "pdca"), { size: "lg", align: "left", hidden: false, image: "0d8f1c3e-1111-4222-8333-944455556666" });
  assert.deepEqual(figureSetting(f, "fuelChart"), { size: "lg", align: "center", hidden: true, image: null });
  assert.deepEqual(figureSetting({}, "pdca"), { size: "sm", align: "center", hidden: false, image: null });
});

test("fuelSummary: alleen 'Brandstofverbruik …' telt als brandstofgebruik (zoals het jaarverslag)", () => {
  const l = (name: string, quantity: number) => ({ name, unit: "liter", scope: 1, group: "Brandstofverbruik wagenpark", quantity, kg: 0 });
  const r = fuelSummary(
    [
      { year: 2024, lines: [l("Brandstofverbruik wagenpark - diesel", 1670419), l("Brandstofverbruik - HVO100", 43897), l("Aspen", 753), l("Propaan", 782)] },
      { year: 2025, lines: [l("Brandstofverbruik wagenpark - diesel", 1556388), l("Brandstofverbruik - HVO100", 7915), l("Aspen", 1185), l("Propaan", 350)] },
    ],
    2025,
  );
  assert.equal(r.perYear[1].total, 1556388 + 7915);
  assert.ok(!r.carriers.includes("Aspen") && !r.carriers.includes("Propaan"));
});
