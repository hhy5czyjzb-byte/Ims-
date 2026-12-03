import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  Packer,
  PageNumber,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from "docx";
import type { ExportBlock } from "@/lib/page-export";
import { headerInfo } from "@/lib/xlsx-writer";

/**
 * Word-uitdraai (.docx) van een pagina: logo van Rouwmaat Groep in de koptekst van elke pagina,
 * titel en datum bovenaan, koppen, tekst en tabellen; voettekst met paginanummer.
 * Brede tabellen (meer dan 6 kolommen) → liggend.
 */
const FONT = "Arial";

/**
 * Kolombreedtes (twips) naar de inhoud: lange tekst (herkomst, omschrijving) krijgt meer ruimte dan getallen,
 * en alles past samen precies binnen de paginabreedte.
 */
export function columnWidths(rows: string[][], cols: number, total: number): number[] {
  const weight = Array.from({ length: cols }, (_, c) => {
    let longest = 0;
    let word = 0;
    for (const r of rows)
      for (const line of (r[c] ?? "").split("\n")) {
        longest = Math.max(longest, line.length);
        for (const w of line.split(/\s+/)) word = Math.max(word, w.length);
      }
    return Math.min(45, Math.max(5, word + 1, Math.sqrt(longest) * 4));
  });
  const sum = weight.reduce((n, w) => n + w, 0);
  const out = weight.map((w) => Math.floor((total * w) / sum));
  out[out.length - 1] += total - out.reduce((n, w) => n + w, 0);
  return out;
}
const RED = "E30613";
const GREY = "666666";

export async function buildDocx(input: {
  title: string;
  subtitle: string;
  blocks: ExportBlock[];
  logo: { png: Uint8Array; width: number; height: number } | null;
}): Promise<Blob> {
  const { title, subtitle, blocks, logo } = input;
  const wide = blocks.some((b) => b.kind === "table" && Math.max(...b.rows.map((r) => r.length)) > 6);
  const logoWidth = 140;
  const pageWidth = wide ? 14_838 : 9_906;
  const none = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const info = headerInfo(subtitle);
  // Koptekst op elke pagina: logo links, 'Integraal managementsysteem / Uitgedraaid op … door …' rechts, rode lijn eronder.
  const header = new Header({
    children: [
      new Table({
        width: { size: pageWidth, type: WidthType.DXA },
        columnWidths: [Math.round(pageWidth * 0.45), pageWidth - Math.round(pageWidth * 0.45)],
        layout: TableLayoutType.FIXED,
        borders: {
          top: none,
          left: none,
          right: none,
          insideHorizontal: none,
          insideVertical: none,
          bottom: { style: BorderStyle.SINGLE, size: 8, color: RED },
        },
        rows: [
          new TableRow({
            children: [
              new TableCell({
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 80, left: 0, right: 0 },
                children: [
                  new Paragraph({
                    children: logo
                      ? [
                          new ImageRun({
                            type: "png",
                            data: logo.png,
                            transformation: { width: logoWidth, height: Math.round((logoWidth * logo.height) / logo.width) },
                            altText: { name: "Logo", description: "Logo Rouwmaat Groep", title: "Rouwmaat Groep" },
                          }),
                        ]
                      : [new TextRun({ text: "Rouwmaat Groep", bold: true, color: RED, font: FONT, size: 28 })],
                  }),
                ],
              }),
              new TableCell({
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 80, left: 0, right: 0 },
                children: (info.length ? info : ["Integraal managementsysteem"]).map(
                  (line) => new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: line, color: GREY, font: FONT, size: 15 })] }),
                ),
              }),
            ],
          }),
        ],
      }),
    ],
  });
  const footer = new Footer({
    children: [
      new Paragraph({
        tabStops: [{ type: "right", position: wide ? 14_838 : 9_906 }],
        children: [
          new TextRun({ text: `Rouwmaat Groep · ${title}`, color: GREY, font: FONT, size: 16 }),
          new TextRun({ children: ["\tPagina ", PageNumber.CURRENT, " van ", PageNumber.TOTAL_PAGES], color: GREY, font: FONT, size: 16 }),
        ],
      }),
    ],
  });

  const body: (Paragraph | Table)[] = [
    // Datum en gebruiker staan in de koptekst.
    new Paragraph({
      heading: HeadingLevel.TITLE,
      spacing: { after: 200 },
      children: [new TextRun({ text: title, bold: true, color: RED, font: FONT, size: 36 })],
    }),
  ];
  let first = true;
  for (const b of blocks) {
    if (b.kind === "heading") {
      // De h1 van de pagina staat al als titel bovenaan.
      if (first && b.level === 1) {
        first = false;
        continue;
      }
      body.push(
        new Paragraph({
          heading: b.level === 1 ? HeadingLevel.HEADING_1 : b.level === 2 ? HeadingLevel.HEADING_2 : HeadingLevel.HEADING_3,
          spacing: { before: 240, after: 80 },
          keepNext: true,
          children: [new TextRun({ text: b.text, bold: true, font: FONT, size: b.level === 1 ? 28 : b.level === 2 ? 24 : 21 })],
        }),
      );
    } else if (b.kind === "text") {
      body.push(
        new Paragraph({
          spacing: { after: 60 },
          children: b.text
            .split("\n")
            .flatMap((line, i) => [...(i ? [new TextRun({ break: 1, text: "" })] : []), new TextRun({ text: line, font: FONT, size: 19 })]),
        }),
      );
    } else {
      const cols = Math.max(...b.rows.map((r) => r.length));
      const widths = columnWidths(b.rows, cols, wide ? 14_838 : 9_906);
      if (b.caption)
        body.push(
          new Paragraph({
            spacing: { before: 200, after: 80 },
            keepNext: true,
            children: [new TextRun({ text: b.caption, bold: true, color: RED, font: FONT, size: 20 })],
          }),
        );
      body.push(
        new Table({
          width: { size: widths.reduce((n, w) => n + w, 0), type: WidthType.DXA },
          columnWidths: widths,
          layout: TableLayoutType.FIXED,
          rows: b.rows.map(
            (r, i) =>
              new TableRow({
                tableHeader: i < b.headerRows,
                cantSplit: true,
                children: Array.from({ length: cols }, (_, c) => {
                  const text = r[c] ?? "";
                  const header = i < b.headerRows;
                  const numeric = !header && /^-?[\d.]+(,\d+)?( ?(%|t|kg|GJ))?$/.test(text.trim());
                  return new TableCell({
                    width: { size: widths[c], type: WidthType.DXA },
                    // Kopregel in de huisstijl (zoals in Excel): rood met witte tekst.
                    shading: header ? { type: ShadingType.CLEAR, fill: RED, color: "auto" } : undefined,
                    margins: { top: 40, bottom: 40, left: 80, right: 80 },
                    children: [
                      new Paragraph({
                        alignment: numeric ? AlignmentType.RIGHT : AlignmentType.LEFT,
                        children: text
                          .split("\n")
                          .flatMap((line, k) => [
                            ...(k ? [new TextRun({ break: 1, text: "" })] : []),
                            new TextRun({ text: line, bold: header, color: header ? "FFFFFF" : undefined, font: FONT, size: 17 }),
                          ]),
                      }),
                    ],
                  });
                }),
              }),
          ),
        }),
        new Paragraph({ spacing: { after: 120 }, children: [] }),
      );
    }
    first = false;
  }

  const doc = new Document({
    creator: "Rouwmaat Groep · IMS",
    title,
    styles: { default: { document: { run: { font: FONT, size: 19 } } } },
    sections: [
      {
        properties: {
          page: {
            // docx wisselt breedte en hoogte zelf om bij liggend.
            size: { orientation: wide ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT, width: 11_906, height: 16_838 },
            margin: { top: 1_300, bottom: 1_000, left: 1_000, right: 1_000, header: 450, footer: 500 },
          },
        },
        headers: { default: header },
        footers: { default: footer },
        children: body,
      },
    ],
  });
  return Packer.toBlob(doc);
}
