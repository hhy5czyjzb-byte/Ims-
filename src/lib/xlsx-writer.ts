import JSZip from "jszip";

/**
 * Eenvoudige .xlsx-schrijver (Office Open XML) op basis van JSZip, zonder het verouderde npm-pakket `xlsx`.
 * Per tabblad: logo linksboven, titel en regel met datum/gebruiker, daarna één of meer tabellen
 * (kopregel vet met grijze achtergrond, getallen als echte getallen, kolombreedte op de inhoud).
 */

/** Opmaak van een cel met een getal, datum of formule. */
export type CellStyle =
  | "text"
  | "wrap"
  | "num"
  | "int"
  | "dec1"
  | "dec2"
  | "factor"
  | "pct"
  | "date"
  | "total"
  | "totalText"
  | "bold"
  | "totalNum"
  | "totalPct"
  | "good"
  | "warn"
  | "bad"
  | "center";
/**
 * Cel: tekst (een getal in NL-notatie wordt een getal), een getal, of een object met formule en/of waarde.
 * In een formule wordt `{r}` het eigen rijnummer en `{row:N}` het rijnummer van regel N (0 = eerste kopregel) van dezelfde tabel.
 * Een formule krijgt bij voorkeur ook de uitkomst (`v`), zodat programma's zonder herberekening hem tonen.
 */
export type XCell = string | number | null | { f?: string; v?: string | number | Date | null; s?: CellStyle };
export type SheetTable = { title?: string; rows: XCell[][]; headerRows: number; autoFilter?: boolean };
export type SheetInput = {
  name: string;
  title: string;
  subtitle?: string;
  tables: SheetTable[];
  notes?: string[];
  /** Vaste kolombreedtes (tekens); anders op de inhoud. */
  widths?: number[];
  /** Liggend afdrukken (standaard bij meer dan 6 kolommen). */
  landscape?: boolean;
};

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // Ongeldige XML-tekens (stuurtekens) weglaten.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "");

/** Kolomletter(s): 0 → A, 25 → Z, 26 → AA. */
export function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/**
 * Getal uit een cel in Nederlandse notatie ("5.723,9", "-12", "1.234") → number; anders null.
 * Percentages, eenheden en codes (bijv. "W001", "12-03-2026") blijven tekst.
 */
export function cellNumber(text: string): number | null {
  const s = text.trim();
  if (!/^-?\d{1,3}(\.\d{3})*(,\d+)?$|^-?\d+(,\d+)?$/.test(s)) return null;
  // Voorloopnullen (bijv. postcode, artikelnummer "007") als tekst houden.
  if (/^-?0\d/.test(s)) return null;
  const n = Number(s.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Tabbladnaam: max. 31 tekens, zonder : \ / ? * [ ], uniek binnen de werkmap. */
export function sheetName(name: string, used: Set<string>): string {
  const base = (
    name
      .replace(/[:\\/?*[\]]/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Blad"
  ).slice(0, 31);
  let n = base;
  for (let i = 2; used.has(n.toLowerCase()); i++) n = `${base.slice(0, 31 - String(i).length - 1)} ${i}`;
  used.add(n.toLowerCase());
  return n;
}

// Stijlen (index in cellXfs). Kopregel in de huisstijl: rood met witte, vette tekst.
const XF = {
  text: 0,
  header: 1,
  title: 2,
  num: 3,
  wrap: 4,
  subtitle: 5,
  tableTitle: 6,
  int: 7,
  dec1: 8,
  dec2: 9,
  factor: 10,
  pct: 11,
  date: 12,
  total: 13,
  totalText: 14,
  bold: 15,
  totalNum: 16,
  totalPct: 17,
  good: 18,
  warn: 19,
  bad: 20,
  center: 21,
} as const;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="7"><numFmt numFmtId="164" formatCode="#,##0.###"/><numFmt numFmtId="165" formatCode="#,##0"/><numFmt numFmtId="166" formatCode="#,##0.0"/><numFmt numFmtId="167" formatCode="#,##0.00"/><numFmt numFmtId="168" formatCode="0.000000"/><numFmt numFmtId="169" formatCode="0.00%"/><numFmt numFmtId="170" formatCode="dd-mm-yyyy"/></numFmts>
<fonts count="6">
<font><sz val="10"/><name val="Arial"/></font>
<font><b/><sz val="10"/><name val="Arial"/></font>
<font><b/><sz val="14"/><color rgb="FFE30613"/><name val="Arial"/></font>
<font><sz val="9"/><color rgb="FF666666"/><name val="Arial"/></font>
<font><b/><sz val="11"/><color rgb="FFC00D0D"/><name val="Arial"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
</fonts>
<fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE30613"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F2F2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC6EFCE"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFEB9C"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFC7CE"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="3"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFD1D3D4"/></bottom><diagonal/></border><border><left/><right/><top style="thin"><color rgb="FF333333"/></top><bottom style="thin"><color rgb="FF333333"/></bottom><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="22">
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="5" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="168" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="169" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="170" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="166" fontId="1" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="3" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="164" fontId="1" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="169" fontId="1" fillId="3" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"><alignment vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="1" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment horizontal="center" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Excel-datumgetal (dagen sinds 30-12-1899) van een UTC-datum. */
export const excelDate = (d: Date) => d.getTime() / 86_400_000 + 25_569;

/**
 * Waarde uit een register of van de pagina als getypeerde cel: datums (dd-mm-jjjj) als echte datum, percentages
 * ("85%", "12,5 %") als percentage, getallen als getal (tekst in NL-notatie herkent de schrijver zelf), ja/nee als tekst.
 * Codes zoals "R01", "W001" of "007" blijven tekst.
 */
export function toXCell(v: unknown, total = false): XCell {
  if (v === null || v === undefined || v === "") return total ? { v: "", s: "totalText" } : "";
  if (v instanceof Date) return { v, s: "date" };
  if (typeof v === "boolean") return v ? "ja" : "nee";
  if (typeof v === "number") return Number.isFinite(v) ? (total ? { v, s: "totalNum" } : v) : "";
  const s = String(v).trim();
  const d = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
  if (d) {
    const date = new Date(Date.UTC(Number(d[3]), Number(d[2]) - 1, Number(d[1])));
    if (date.getUTCDate() === Number(d[1]) && date.getUTCMonth() === Number(d[2]) - 1) return { v: date, s: "date" };
  }
  const pct = /^(-?\d{1,3}(?:\.\d{3})*(?:,\d+)?|-?\d+(?:,\d+)?)\s?%$/.exec(s);
  if (pct) {
    const n = Number(pct[1].replace(/\./g, "").replace(",", "."));
    if (Number.isFinite(n)) return { v: n / 100, s: total ? "totalPct" : "pct" };
  }
  if (total) {
    const n = cellNumber(s);
    return n !== null ? { v: n, s: "totalNum" } : { v: s, s: "totalText" };
  }
  return s;
}

/** Totaalregel? (eerste gevulde cel begint met "Totaal" of "Som") */
export const isTotalRow = (cells: unknown[]) => {
  const first = cells.find((c) => c !== null && c !== undefined && String(c).trim() !== "");
  return typeof first === "string" && /^(totaal|som|subtotaal)\b/i.test(first.trim());
};

/**
 * Register als Excel in de huisstijl: logo, titel, regel met datum/gebruiker, rode kopregel, filter, vaste kopregel,
 * datums en getallen als echte waarden. Voor de exports van de registers (naast de CSV voor herimport).
 */
export function registerSheet(p: { name: string; title: string; subtitle: string; header: string[]; rows: unknown[][]; notes?: string[] }): SheetInput {
  return {
    name: p.name,
    title: p.title,
    subtitle: p.subtitle,
    landscape: p.header.length > 6,
    tables: [
      {
        rows: [p.header, ...p.rows.map((r) => r.map((c) => toXCell(c)))],
        headerRows: 1,
        autoFilter: p.rows.length > 0,
      },
    ],
    notes: p.notes,
  };
}

const LOGO_ROWS = 3; // rij 1–3 voor het logo

/**
 * Regels voor rechts in de koptekst uit de ondertitel ('Rouwmaat Groep · Integraal managementsysteem · uitgedraaid op …
 * door …'): de bedrijfsnaam vervalt (het logo staat ernaast), elke regel met een hoofdletter.
 */
export function headerInfo(subtitle: string | undefined): string[] {
  if (!subtitle) return [];
  return subtitle
    .split(" · ")
    .map((p) => p.trim())
    .filter((p) => p && p !== "Rouwmaat Groep")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1));
}

/** Tekst voor een Excel-koptekst: '&' is daar een stuurteken en wordt '&&'. */
const hfText = (t: string) => t.replace(/&/g, "&&");

type BuiltSheet = { xml: string; filterRef: string | null; printArea: string; printTitles: number | null };

function sheetXml(sheet: SheetInput, hasLogo: boolean): BuiltSheet {
  const rows: string[] = [];
  const widths: number[] = [];
  let r = 0;
  let headerRow: number | null = null;
  const cell = (c: number, text: string, style: number) => {
    const ref = `${colName(c)}${r}`;
    const num = style === 0 ? cellNumber(text) : null;
    if (num !== null) return `<c r="${ref}" s="3"><v>${num}</v></c>`;
    if (!text) return "";
    return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(text)}</t></is></c>`;
  };
  /** Cel uit een tabel: tekst, getal, datum of formule. `rowOf` = rijnummers van de regels van deze tabel. */
  const xcell = (c: number, v: XCell, header: boolean, rowOf: number[]): { xml: string; len: number } => {
    if (v === null || v === "") return { xml: "", len: 0 };
    if (typeof v === "string") return { xml: cell(c, v, header ? XF.header : XF.text), len: Math.max(...v.split("\n").map((l) => l.length)) };
    const ref = `${colName(c)}${r}`;
    if (typeof v === "number") return { xml: Number.isFinite(v) ? `<c r="${ref}" s="${XF.num}"><v>${v}</v></c>` : "", len: 12 };
    const val = v.v instanceof Date ? excelDate(v.v) : v.v;
    const st = XF[v.s ?? (v.v instanceof Date ? "date" : typeof val === "number" || v.f ? "num" : "text")];
    const f = v.f ? `<f>${esc(v.f.replace(/\{r\}/g, String(r)).replace(/\{row:(\d+)\}/g, (_, n) => String(rowOf[Number(n)] ?? r)))}</f>` : "";
    if (typeof val === "string")
      return {
        xml: `<c r="${ref}" t="${f ? "str" : "inlineStr"}" s="${st}">${f}${f ? `<v>${esc(val)}</v>` : `<is><t xml:space="preserve">${esc(val)}</t></is>`}</c>`,
        len: val.length,
      };
    if (typeof val === "number" && Number.isFinite(val)) return { xml: `<c r="${ref}" s="${st}">${f}<v>${val}</v></c>`, len: 12 };
    return { xml: f ? `<c r="${ref}" s="${st}">${f}</c>` : "", len: 10 };
  };
  let filterRef: string | null = null;
  const row = (cells: string, height?: number) => {
    r++;
    rows.push(`<row r="${r}"${height ? ` ht="${height}" customHeight="1"` : ""}>${cells}</row>`);
  };
  if (hasLogo) for (let i = 0; i < LOGO_ROWS; i++) row("", 16);
  // Op het scherm: logo, de regel met datum/gebruiker en dan de titel. Bij afdrukken staan logo en die regel in de
  // koptekst van elke pagina; het afdrukbereik begint daarom bij de titel.
  if (sheet.subtitle) {
    r++;
    rows.push(`<row r="${r}">${cell(0, sheet.subtitle, 5)}</row>`);
  }
  r++;
  const titleRow = r;
  rows.push(`<row r="${r}" ht="20" customHeight="1">${cell(0, sheet.title, 2)}</row>`);
  for (const t of sheet.tables) {
    r++; // lege regel
    rows.push(`<row r="${r}"/>`);
    if (t.title) {
      r++;
      rows.push(`<row r="${r}">${cell(0, t.title, 6)}</row>`);
    }
    const rowOf = t.rows.map((_, i) => r + 1 + i);
    if (t.autoFilter && t.rows.length > t.headerRows) {
      const lastCol = Math.max(...t.rows.map((x) => x.length)) - 1;
      filterRef = `A${rowOf[t.headerRows - 1]}:${colName(lastCol)}${rowOf[rowOf.length - 1]}`;
    }
    t.rows.forEach((cells, i) => {
      const header = i < t.headerRows;
      r++;
      if (header && headerRow === null && sheet.tables.length === 1) headerRow = r;
      const out = cells.map((v, c) => xcell(c, v, header, rowOf));
      // Kopregel met vaste kolombreedtes: hoogte op het aantal regels van de langste (teruglopende) kop.
      const lines =
        header && sheet.widths
          ? Math.max(1, ...cells.map((v, c) => (typeof v === "string" ? Math.ceil(v.length / Math.max(4, (sheet.widths![c] ?? 10) - 1)) : 1)))
          : 0;
      rows.push(`<row r="${r}"${lines > 1 ? ` ht="${lines * 13}" customHeight="1"` : ""}>${out.map((o) => o.xml).join("")}</row>`);
      out.forEach((o, c) => {
        widths[c] = Math.max(widths[c] ?? 8, Math.min(45, o.len + 2));
      });
    });
  }
  // Toelichting onder de tabellen over de volle breedte (samengevoegde cellen, hoogte op de tekst).
  const merges: string[] = [];
  const span = Math.max(1, sheet.widths?.length ?? widths.length);
  const spanWidth = (sheet.widths ?? widths).reduce((n, w) => n + w, 0) || 80;
  for (const n of sheet.notes ?? []) {
    r += 2;
    rows.push(`<row r="${r - 1}"/>`);
    rows.push(`<row r="${r}" ht="${Math.max(1, Math.ceil(n.length / (spanWidth * 1.1))) * 13}" customHeight="1">${cell(0, n, 4)}</row>`);
    if (span > 1) merges.push(`A${r}:${colName(span - 1)}${r}`);
  }
  sheet.widths?.forEach((w, i) => (widths[i] = w));
  const landscape = sheet.landscape ?? widths.length > 6;
  const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>` : "";
  // Kopregel vastzetten bij één tabel per tabblad.
  const pane =
    headerRow !== null
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${headerRow}" topLeftCell="A${headerRow + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  // Koptekst bij afdrukken: logo links (&G = afbeelding uit de VML-tekening), datum/gebruiker rechts in grijs.
  const info = headerInfo(sheet.subtitle).map(hfText).join("\n");
  const oddHeader = `${hasLogo ? "&L&G" : '&L&"-,Bold"&11&KE30613Rouwmaat Groep'}${info ? `&R&8&K666666${info}` : ""}`;
  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>${pane}<sheetFormatPr defaultRowHeight="13"/>${cols}<sheetData>${rows.join("")}</sheetData>${filterRef ? `<autoFilter ref="${filterRef}"/>` : ""}${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` : ""}<pageMargins left="0.5" right="0.5" top="0.95" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="${landscape ? "landscape" : "portrait"}" fitToWidth="1" fitToHeight="0"/><headerFooter><oddHeader>${esc(oddHeader)}</oddHeader><oddFooter>&amp;L${esc("Rouwmaat Groep · IMS")}&amp;RPagina &amp;P van &amp;N</oddFooter></headerFooter>${hasLogo ? `<drawing r:id="rId1"/><legacyDrawingHF r:id="rId2"/>` : ""}</worksheet>`;
  const lastCol = colName(Math.max(1, widths.length) - 1);
  return { xml, filterRef, printArea: `$A$${titleRow}:$${lastCol}$${r}`, printTitles: headerRow };
}

function drawingXml(logo: { width: number; height: number }): string {
  // Logo ca. 190 px breed (verhouding behouden); 1 px = 9525 EMU.
  const w = 190;
  const h = Math.round((w * logo.height) / logo.width);
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<xdr:oneCellAnchor><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:ext cx="${w * 9525}" cy="${h * 9525}"/>
<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo Rouwmaat Groep" descr="Logo Rouwmaat Groep"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr>
<xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill>
<xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * 9525}" cy="${h * 9525}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>
</xdr:wsDr>`;
}

/** Logo links in de koptekst: VML-tekening met de vorm 'LH' (left header), maten in punten. */
function headerVml(logo: { width: number; height: number }, sheet: number): string {
  const w = 105;
  const h = Math.round(((w * logo.height) / logo.width) * 10) / 10;
  return `<xml xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
<o:shapelayout v:ext="edit"><o:idmap v:ext="edit" data="${sheet + 1}"/></o:shapelayout>
<v:shapetype id="_x0000_t75" coordsize="21600,21600" o:spt="75" o:preferrelative="t" path="m@4@5l@4@11@9@11@9@5xe" filled="f" stroked="f"><v:stroke joinstyle="miter"/><v:formulas><v:f eqn="if lineDrawn pixelLineWidth 0"/><v:f eqn="sum @0 1 0"/><v:f eqn="sum 0 0 @1"/><v:f eqn="prod @2 1 2"/><v:f eqn="prod @3 21600 pixelWidth"/><v:f eqn="prod @3 21600 pixelHeight"/><v:f eqn="sum @0 0 1"/><v:f eqn="prod @6 1 2"/><v:f eqn="prod @7 21600 pixelWidth"/><v:f eqn="sum @8 21600 0"/><v:f eqn="prod @7 21600 pixelHeight"/><v:f eqn="sum @10 21600 0"/></v:formulas><v:path o:extrusionok="f" gradientshapeok="t" o:connecttype="rect"/><o:lock v:ext="edit" aspectratio="t"/></v:shapetype>
<v:shape id="LH" o:spid="_x0000_s${1024 * (sheet + 1) + 1}" type="#_x0000_t75" style="position:absolute;margin-left:0;margin-top:0;width:${w}pt;height:${h}pt;z-index:1"><v:imagedata o:relid="rId1" o:title="Logo Rouwmaat Groep"/><o:lock v:ext="edit" rotation="t"/></v:shape>
</xml>`;
}

/** Werkmap als bytes. `logo` = PNG met afmetingen (optioneel). */
export async function buildXlsx(sheets: SheetInput[], logo?: { png: Uint8Array; width: number; height: number } | null): Promise<Uint8Array> {
  const zip = new JSZip();
  const used = new Set<string>();
  const names = sheets.map((s) => sheetName(s.name, used));
  const hasLogo = !!logo;
  const built = sheets.map((s) => sheetXml(s, hasLogo));
  const abs = (ref: string) => ref.replace(/([A-Z]+)(\d+)/g, "$$$1$$$2");
  const quoted = (i: number) => `'${esc(names[i].replace(/'/g, "''"))}'`;
  // Afdrukbereik vanaf de titel (logo en datum/gebruiker staan dan in de koptekst) en de kopregel op elke pagina.
  const defined = [
    ...built.map((b, i) =>
      b.filterRef ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${quoted(i)}!${abs(b.filterRef)}</definedName>` : "",
    ),
    ...built.map((b, i) => `<definedName name="_xlnm.Print_Area" localSheetId="${i}">${quoted(i)}!${b.printArea}</definedName>`),
    ...built.map((b, i) =>
      b.printTitles ? `<definedName name="_xlnm.Print_Titles" localSheetId="${i}">${quoted(i)}!$${b.printTitles}:$${b.printTitles}</definedName>` : "",
    ),
  ].join("");
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="vml" ContentType="application/vnd.openxmlformats-officedocument.vmlDrawing"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>${sheets
      .map(
        (_, i) =>
          `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>${hasLogo ? `<Override PartName="/xl/drawings/drawing${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>` : ""}`,
      )
      .join("")}</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`,
  );
  zip.file(
    "docProps/core.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(sheets[0]?.title ?? "")}</dc:title><dc:creator>Rouwmaat Groep · IMS</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names
      .map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
      .join("")}</sheets>${defined ? `<definedNames>${defined}</definedNames>` : ""}<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets
      .map(
        (_, i) =>
          `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
      )
      .join(
        "",
      )}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
  );
  zip.file("xl/styles.xml", STYLES);
  sheets.forEach((_, i) => {
    zip.file(`xl/worksheets/sheet${i + 1}.xml`, built[i].xml);
    if (logo) {
      zip.file(
        `xl/worksheets/_rels/sheet${i + 1}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${i + 1}.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/vmlDrawing" Target="../drawings/vmlDrawingHF${i + 1}.vml"/></Relationships>`,
      );
      zip.file(`xl/drawings/vmlDrawingHF${i + 1}.vml`, headerVml(logo, i));
      zip.file(
        `xl/drawings/_rels/vmlDrawingHF${i + 1}.vml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>`,
      );
      zip.file(`xl/drawings/drawing${i + 1}.xml`, drawingXml(logo));
      zip.file(
        `xl/drawings/_rels/drawing${i + 1}.xml.rels`,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo.png"/></Relationships>`,
      );
    }
  });
  if (logo) zip.file("xl/media/logo.png", logo.png);
  return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
}
