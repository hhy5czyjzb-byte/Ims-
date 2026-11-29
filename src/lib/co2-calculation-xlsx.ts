import { SCOPE_NAME } from "@/lib/co2";
import type { loadCalculation } from "@/lib/co2-calculation";
import type { SheetInput, XCell } from "@/lib/xlsx-writer";

/**
 * Rekenbestand (Excel) van de CO2-footprint voor de auditor, in de huisstijl en met het logo. Elke verbruiksregel met
 * alle rekenstappen als **echte formules** (dagen, deel in het jaar, toegerekende hoeveelheid, uitstoot), naast de
 * uitkomst volgens het IMS en het verschil; per emissiestroom en per scope opgeteld met SOMMEN.ALS, en een controle
 * tegen de emissie-inventaris. Zo is de berekening in Excel volledig na te rekenen. Puur: geeft de tabbladen terug.
 */

type Calc = Awaited<ReturnType<typeof loadCalculation>>;
export type CalcWorkbookMeta = { typeLabel: string; subtitle: string };

export const REGELS = "Verbruiksregels";
const REF = `'${REGELS}'!`;

/** Kolommen van het tabblad Verbruiksregels (letter = positie). */
const COLS = [
  "Nr.",
  "Emissiestroom",
  "Scope",
  "Eenheid",
  "Periode begin",
  "Periode eind",
  "Dagen in periode",
  "Dagen in verslagjaar",
  "Deel in verslagjaar",
  "Hoeveelheid",
  "Organisatie",
  "Organisatiegrens %",
  "Toegerekende hoeveelheid",
  "Factor bepaald op",
  "Emissiefactor (kg CO2 per eenheid)",
  "Uitstoot (kg CO2)",
  "Uitstoot (t CO2)",
  "Uitstoot volgens IMS (kg CO2)",
  "Verschil (kg CO2)",
] as const;

export const HERKOMST_REGELS = "Herkomst per regel";

export function calculationWorkbook(calc: Calc, meta: CalcWorkbookMeta): SheetInput[] {
  const { year, inv } = calc;
  const factorById = new Map(calc.usedFactors.map((f) => [f.id, f]));
  const y0 = `DATE(${year},1,1)`;
  const y1 = `DATE(${year + 1},1,1)`;

  // 1. Verbruiksregels: elke rekenstap als formule.
  const head: XCell[] = COLS.map((c) => c.replace("verslagjaar", String(year)));
  const regels: XCell[][] = [head];
  const origin: XCell[][] = [
    [
      "Nr.",
      "Emissiestroom",
      "Periode begin",
      "Periode eind",
      "Herkomst verbruik",
      "Omschrijving",
      "Vestiging",
      "Factor geldig vanaf",
      "Bron emissiefactor",
      "Ingevoerd door",
      "Ingevoerd op",
      "Gewijzigd op",
    ],
  ];
  let nr = 0;
  for (const s of calc.streams)
    for (const r of s.records) {
      nr++;
      const f = r.factorId ? factorById.get(r.factorId) : undefined;
      const days = Math.round((r.periodEnd.getTime() - r.periodStart.getTime()) / 86_400_000) + 1;
      regels.push([
        nr,
        s.name,
        SCOPE_NAME[s.scope],
        s.unit,
        { v: r.periodStart },
        { v: r.periodEnd },
        { f: "F{r}-E{r}+1", v: days, s: "int" },
        { f: `MAX(0,MIN(F{r}+1,${y1})-MAX(E{r},${y0}))`, v: Math.round(r.fraction * days), s: "int" },
        { f: "IF(G{r}<=0,0,MIN(1,H{r}/G{r}))", v: r.fraction, s: "pct" },
        { v: r.quantity, s: "num" },
        r.organisation ?? "",
        { v: r.boundaryPct, s: "num" },
        { f: "J{r}*L{r}/100*I{r}", v: r.allocated, s: "dec2" },
        { v: r.factorDate },
        r.factorKg === null ? "" : { v: r.factorKg, s: "factor" },
        { f: 'IF(O{r}="","",M{r}*O{r})', v: r.kg ?? "", s: "dec2" },
        { f: 'IF(P{r}="","",P{r}/1000)', v: r.kg === null ? "" : r.kg / 1000, s: "dec2" },
        r.kg === null ? "" : { v: r.kg, s: "dec2" },
        { f: 'IF(OR(P{r}="",R{r}=""),"",P{r}-R{r})', v: r.kg === null ? "" : 0, s: "dec2" },
      ]);
      origin.push([
        nr,
        s.name,
        { v: r.periodStart },
        { v: r.periodEnd },
        r.source,
        r.description ?? "",
        r.location ?? "",
        f ? { v: f.validFrom } : "",
        f?.source ?? (r.factorKg === null ? "geen geldige emissiefactor" : ""),
        r.createdBy ?? "",
        { v: r.createdAt },
        { v: r.updatedAt },
      ]);
    }
  const last = regels.length - 1;
  const sub = (col: string) => ({ f: `SUBTOTAL(9,${col}{row:1}:${col}{row:${last}})`, s: "total" as const });
  regels.push([
    { v: "", s: "totalText" },
    { v: "Totaal (van de getoonde regels; filter op een emissiestroom voor het subtotaal)", s: "totalText" },
    ...Array.from({ length: 10 }, () => ({ v: "", s: "totalText" as const })),
    { v: "", s: "totalText" },
    { v: "", s: "totalText" },
    { v: "", s: "totalText" },
    { ...sub("P"), v: calc.streams.reduce((n, s) => n + s.kg, 0) },
    { ...sub("Q"), v: calc.streams.reduce((n, s) => n + s.kg, 0) / 1000 },
    { ...sub("R"), v: calc.streams.reduce((n, s) => n + s.kg, 0) },
    { ...sub("S"), v: 0 },
  ]);

  // 2. Per emissiestroom: optellingen uit de verbruiksregels.
  const total = inv.totalKg;
  const streams: XCell[][] = [
    ["Emissiestroom", "Scope", "Eenheid", "Aantal regels", "Hoeveelheid", "Toegerekende hoeveelheid", "Uitstoot (kg CO2)", "Uitstoot (t CO2)", "Aandeel"],
  ];
  const crit = `${REF}$B:$B,A{r},${REF}$C:$C,B{r}`;
  for (const s of calc.streams)
    streams.push([
      s.name,
      SCOPE_NAME[s.scope],
      s.unit,
      { f: `COUNTIFS(${crit})`, v: s.records.length, s: "int" },
      { f: `SUMIFS(${REF}$J:$J,${crit})`, v: s.quantity, s: "dec2" },
      { f: `SUMIFS(${REF}$M:$M,${crit})`, v: s.allocated, s: "dec2" },
      { f: `SUMIFS(${REF}$P:$P,${crit})`, v: s.kg, s: "dec2" },
      { f: "G{r}/1000", v: s.kg / 1000, s: "dec2" },
      { f: `IF(G{row:${calc.streams.length + 1}}=0,0,G{r}/G{row:${calc.streams.length + 1}})`, v: total ? s.kg / total : 0, s: "pct" },
    ]);
  const sn = calc.streams.length;
  streams.push([
    { v: "Totaal", s: "totalText" },
    { v: "", s: "totalText" },
    { v: "", s: "totalText" },
    { f: `SUM(D{row:1}:D{row:${sn}})`, v: calc.recordCount, s: "total" },
    { v: "", s: "totalText" },
    { v: "", s: "totalText" },
    { f: `SUM(G{row:1}:G{row:${sn}})`, v: total, s: "total" },
    { f: `SUM(H{row:1}:H{row:${sn}})`, v: total / 1000, s: "total" },
    { f: `SUM(I{row:1}:I{row:${sn}})`, v: 1, s: "pct" },
  ]);

  // 3. Samenvatting met de controle tegen de emissie-inventaris.
  const control: XCell[][] = [["Scope", "Volgens de verbruiksregels (t CO2)", "Emissie-inventaris / jaarverslag (t CO2)", "Verschil (t CO2)", "Controle"]];
  for (const r of calc.reconciliation)
    control.push([
      SCOPE_NAME[r.scope],
      { f: `SUMIFS(${REF}$Q:$Q,${REF}$C:$C,A{r})`, v: r.records / 1000, s: "dec2" },
      { v: r.inventory / 1000, s: "dec2" },
      { f: "B{r}-C{r}", v: (r.records - r.inventory) / 1000, s: "dec2" },
      { f: 'IF(ABS(D{r})<0.0005,"✓ sluit","✗ verschil")', v: r.ok ? "✓ sluit" : "✗ verschil" },
    ]);
  control.push([
    { v: "Totaal", s: "totalText" },
    { f: "SUM(B{row:1}:B{row:3})", v: calc.reconciliation.reduce((n, r) => n + r.records, 0) / 1000, s: "total" },
    { f: "SUM(C{row:1}:C{row:3})", v: total / 1000, s: "total" },
    { f: "B{r}-C{r}", v: (calc.reconciliation.reduce((n, r) => n + r.records, 0) - total) / 1000, s: "total" },
    { f: 'IF(ABS(D{r})<0.0005,"✓ sluit","✗ verschil")', v: calc.reconciled ? "✓ sluit" : "✗ verschil", s: "totalText" },
  ]);
  const kpi: XCell[][] = [
    ["Kengetal", "Waarde", "Toelichting"],
    ["Verslagjaar", { v: year, s: "text" }, "1 januari t/m 31 december"],
    ["Type uitstoot", meta.typeLabel, "Instelling in het IMS (CO2-prestatieladder → Instellingen)"],
    ["Aantal verbruiksregels", { v: calc.recordCount, s: "int" }, `Tabblad ${REGELS}`],
    ["Totale uitstoot (t CO2)", { v: total / 1000, s: "dec2" }, "Scope 1 + scope 2 + zakelijk reizen (emissie-inventaris)"],
    ["FTE", inv.fte ? { v: inv.fte, s: "dec1" } : "", inv.fte ? "Kengetal uit het IMS" : "Nog geen FTE vastgelegd"],
    ["Uitstoot per FTE (t CO2)", inv.fte ? { f: "B{row:4}/B{row:5}", v: total / 1000 / inv.fte, s: "dec2" } : "", "Totale uitstoot ÷ FTE"],
  ];
  if (inv.locationBased)
    kpi.push([
      "Location-based scope 2 (t CO2, ter informatie)",
      inv.locationBased.kg === null ? "" : { v: inv.locationBased.kg / 1000, s: "dec2" },
      `Alle elektriciteit ${inv.locationBased.kwh.toLocaleString("nl-NL", { maximumFractionDigits: 0 })} kWh × factor ${inv.locationBased.carrierName ?? ""}; telt niet mee in het totaal`,
    ]);

  // 4. Rekenmethode in woorden, met de kolommen van het tabblad Verbruiksregels.
  const method: XCell[][] = [
    ["Stap", "Uitleg"],
    [
      "Formule per regel",
      `uitstoot (kg CO2) = hoeveelheid × organisatiegrens % ÷ 100 × deel in ${year} × emissiefactor (kg CO2 per eenheid). In het tabblad ${REGELS}: M = J × L ÷ 100 × I en P = M × O; Q = P ÷ 1.000.`,
    ],
    [
      "1. Verbruik (kolom J)",
      "Uit het CO2-dashboard (Excel, tabblad 'Data scope 1&2', met het regelnummer) of handmatig ingevoerd in het IMS. Per regel (zelfde Nr.) staan de herkomst, de bron, wie hem invoerde en wanneer op het tabblad Herkomst per regel.",
    ],
    [
      "2. Organisatiegrens (kolom L)",
      calc.organisations.length
        ? `Aandeel van de organisatie binnen de grens: ${calc.organisations.map((o) => `${o.name} ${o.boundaryPct}%${o.active ? "" : " (niet actief)"}`).join(", ")}. Zie tabblad Organisatiegrens.`
        : "Geen organisaties vastgelegd: alle regels tellen voor 100%.",
    ],
    [
      `3. Deel in ${year} (kolommen G–I)`,
      `Alleen het deel van de periode dat binnen 1-1-${year} t/m 31-12-${year} valt telt mee, naar rato van dagen: I = dagen in ${year} (H) ÷ dagen in de periode (G).`,
    ],
    [
      "4. Emissiefactor (kolommen N–O)",
      `Type uitstoot ${meta.typeLabel}. Per energiedrager de factor die gold op de begindatum van het verbruik (of op 1 januari als het verbruik eerder begon, kolom N). Factoren uit het CO2-dashboard gelden vanaf 1 januari van hun jaar. Bron en laatste wijziging: tabblad Emissiefactoren (en per regel op Herkomst per regel); controleer tegen CO2emissiefactoren.nl.`,
    ],
    [
      "5. Scope (kolom C)",
      "Volgt uit de energiedrager (scope 1 brandstof en gas, scope 2 elektriciteit, zakelijk reizen); een regel kan een afwijkende scope hebben.",
    ],
    [
      "6. Controle (kolommen R–S en tabblad Samenvatting)",
      "Kolom R is de uitkomst volgens het IMS, kolom S het verschil met de formule in Excel (hoort 0 te zijn). De som per scope wordt op het tabblad Samenvatting vergeleken met de emissie-inventaris en het jaarverslag.",
    ],
    [
      "Steekproef",
      "Kies een regel, vergelijk de hoeveelheid met de bron (factuur, tankpas, meterstand), controleer de factor tegen de bron en reken de uitstoot na. Filter op kolom B voor het subtotaal van een emissiestroom.",
    ],
    [
      "Audittrail",
      "Elke wijziging aan verbruik, emissiefactoren, organisatiegrens, kengetallen en instellingen staat met datum, persoon en oude → nieuwe waarde in het CO2-logboek van het IMS.",
    ],
  ];

  // 5. Emissiefactoren, organisatiegrens en herkomst.
  const factors: XCell[][] = [
    [
      "Energiedrager",
      "Eenheid",
      "WTW (kg CO2 per eenheid)",
      "WTW (g CO2 per eenheid)",
      "TTW (g CO2 per eenheid)",
      "Geldig vanaf",
      "Bron",
      "Toelichting",
      "Laatst gewijzigd",
      "Door",
    ],
    ...calc.usedFactors.map((f): XCell[] => [
      f.carrier,
      f.unit,
      { v: f.wtw, s: "factor" },
      { f: "C{r}*1000", v: f.wtw * 1000, s: "dec2" },
      f.ttw === null ? "" : { v: f.ttw * 1000, s: "dec2" },
      { v: f.validFrom },
      f.source ?? "geen bron vermeld",
      f.notes ?? "",
      { v: f.lastChange?.createdAt ?? f.createdAt },
      f.lastChange?.user?.name ?? "",
    ]),
  ];
  const orgs: XCell[][] = [
    ["Organisatie", "Aandeel binnen de organisatiegrens (%)", "Actief"],
    ...calc.organisations.map((o): XCell[] => [o.name, { v: o.boundaryPct, s: "num" }, o.active ? "ja" : "nee"]),
  ];
  const imports: XCell[][] = [
    ["Datum", "Inleesactie", "Door"],
    ...calc.imports.map((i): XCell[] => [{ v: i.createdAt }, i.summary, i.user?.name ?? "onbekend"]),
  ];

  const title = `Berekening CO2-footprint ${year}`;
  return [
    {
      name: "Samenvatting",
      title,
      subtitle: meta.subtitle,
      widths: [44, 26, 30, 18, 14],
      landscape: false,
      tables: [
        { title: `Uitkomst ${year} en controle`, rows: control, headerRows: 1 },
        { title: "Kengetallen", rows: kpi, headerRows: 1 },
      ],
      notes: [
        "De app rekent onafgerond en rondt alleen bij het tonen af. Alle getallen in dit bestand komen uit dezelfde berekening als de footprint en het jaarverslag.",
      ],
    },
    {
      name: "Rekenmethode",
      title: `Zo wordt gerekend (${year})`,
      subtitle: meta.subtitle,
      widths: [36, 110],
      landscape: true,
      tables: [{ rows: method, headerRows: 1 }],
    },
    {
      name: "Per emissiestroom",
      title: `Uitstoot per emissiestroom ${year}`,
      subtitle: meta.subtitle,
      landscape: true,
      tables: [{ rows: streams, headerRows: 1 }],
    },
    {
      name: REGELS,
      title: `Verbruiksregels met alle rekenstappen ${year}`,
      subtitle: meta.subtitle,
      landscape: true,
      widths: [5, 26, 10, 9, 11, 11, 9, 9, 9, 13, 14, 12, 14, 11, 14, 13, 10, 13, 10],
      tables: [{ rows: regels, headerRows: 1, autoFilter: true }],
    },
    {
      name: HERKOMST_REGELS,
      title: `Herkomst van elke verbruiksregel ${year}`,
      subtitle: meta.subtitle,
      landscape: true,
      widths: [5, 26, 11, 11, 34, 30, 16, 11, 30, 16, 11, 11],
      tables: [{ rows: origin, headerRows: 1, autoFilter: true }],
    },
    {
      name: "Emissiefactoren",
      title: `Gebruikte emissiefactoren ${year}`,
      subtitle: meta.subtitle,
      landscape: true,
      tables: [{ rows: factors, headerRows: 1 }],
    },
    { name: "Organisatiegrens", title: "Organisatiegrens", subtitle: meta.subtitle, widths: [40, 22, 10], tables: [{ rows: orgs, headerRows: 1 }] },
    { name: "Inleesacties", title: "Inleesacties CO2-dashboard", subtitle: meta.subtitle, widths: [14, 90, 24], tables: [{ rows: imports, headerRows: 1 }] },
  ];
}
