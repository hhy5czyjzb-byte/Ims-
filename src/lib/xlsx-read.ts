import { DOMParser } from "@xmldom/xmldom";

/**
 * Een .xlsx lezen mét celkleuren (de vulling), wat read-excel-file niet doet. Puur op de XML-delen (@xmldom), zodat het in
 * de browser draait en te testen is. Gebruikt voor het auditprogramma, waar de kleur iets betekent (groen = afgerond).
 */

export type CellFill = { theme?: number; tint?: number; rgb?: string };
export type ReadCell = { value: string; fill?: CellFill };
export type ReadSheet = { name: string; cells: Map<string, ReadCell>; merges: string[] };
export type XlsxParts = { workbook: string; rels: string; sharedStrings?: string; styles?: string; sheets: Record<string, string> };

type El = {
  getAttribute(n: string): string | null;
  getElementsByTagName(n: string): ArrayLike<El>;
  textContent: string | null;
  nodeName: string;
  parentNode?: El | null;
};

const parse = (xml: string) => new DOMParser().parseFromString(xml, "text/xml") as unknown as El;
const all = (el: El, tag: string) => Array.from(el.getElementsByTagName(tag));
const local = (n: string) => n.replace(/^.*:/, "");

function textOf(si: El): string {
  // Gewone tekst (<t>) of opgemaakte tekst (<r><t>…</t></r>); fonetische hulpjes (<rPh>) overslaan.
  return all(si, "t")
    .filter((t) => {
      for (let p = t.parentNode; p && !["si", "is"].includes(local(p.nodeName)); p = p.parentNode) if (local(p.nodeName) === "rPh") return false;
      return true;
    })
    .map((t) => t.textContent ?? "")
    .join("");
}

function fillsFromStyles(styles?: string): (CellFill | undefined)[] {
  if (!styles) return [];
  const doc = parse(styles);
  const fills = all(doc, "fill").map((f): CellFill | undefined => {
    const p = all(f, "patternFill")[0];
    if (!p || (p.getAttribute("patternType") ?? "none") === "none") return undefined;
    const fg = all(p, "fgColor")[0];
    if (!fg) return undefined;
    const theme = fg.getAttribute("theme");
    const tint = fg.getAttribute("tint");
    const rgb = fg.getAttribute("rgb");
    return { theme: theme !== null ? Number(theme) : undefined, tint: tint !== null ? Number(tint) : undefined, rgb: rgb ?? undefined };
  });
  const cellXfs = all(doc, "cellXfs")[0];
  if (!cellXfs) return [];
  return all(cellXfs, "xf").map((xf) => fills[Number(xf.getAttribute("fillId") ?? 0)]);
}

export function parseXlsxParts(parts: XlsxParts): ReadSheet[] {
  const shared = parts.sharedStrings ? all(parse(parts.sharedStrings), "si").map(textOf) : [];
  const xfFill = fillsFromStyles(parts.styles);
  const rels = new Map(all(parse(parts.rels), "Relationship").map((r) => [r.getAttribute("Id"), r.getAttribute("Target") ?? ""]));
  const out: ReadSheet[] = [];
  for (const sh of all(parse(parts.workbook), "sheet")) {
    const name = sh.getAttribute("name") ?? "";
    const rid = sh.getAttribute("r:id") ?? sh.getAttribute("id");
    const target = (rels.get(rid) ?? "").replace(/^\/?(xl\/)?/, "");
    const xml = parts.sheets[target];
    if (!xml) continue;
    const doc = parse(xml);
    const cells = new Map<string, ReadCell>();
    for (const c of all(doc, "c")) {
      const ref = c.getAttribute("r");
      if (!ref) continue;
      const t = c.getAttribute("t");
      const v = all(c, "v")[0]?.textContent ?? "";
      let value = v;
      if (t === "s") value = shared[Number(v)] ?? "";
      else if (t === "inlineStr") value = all(c, "is")[0] ? textOf(all(c, "is")[0]) : "";
      const fill = xfFill[Number(c.getAttribute("s") ?? 0)];
      if (value === "" && !fill) continue;
      cells.set(ref, { value, fill });
    }
    const merges = all(doc, "mergeCell")
      .map((m) => m.getAttribute("ref") ?? "")
      .filter(Boolean);
    out.push({ name, cells, merges });
  }
  return out;
}

/** In de browser: het bestand uitpakken (JSZip) en lezen. */
export async function readXlsxWithFills(data: ArrayBuffer): Promise<ReadSheet[]> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data);
  const read = (p: string) => zip.file(p)?.async("string");
  const sheets: Record<string, string> = {};
  for (const path of Object.keys(zip.files).filter((p) => /^xl\/worksheets\/[^/]+\.xml$/.test(p))) sheets[path.replace(/^xl\//, "")] = (await read(path)) ?? "";
  return parseXlsxParts({
    workbook: (await read("xl/workbook.xml")) ?? "",
    rels: (await read("xl/_rels/workbook.xml.rels")) ?? "",
    sharedStrings: await read("xl/sharedStrings.xml"),
    styles: await read("xl/styles.xml"),
    sheets,
  });
}

/** "AB12" → { col: 28, row: 12 }; kolom 1 = A. */
export function splitRef(ref: string): { col: number; row: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  if (!m) return { col: 0, row: 0 };
  const col = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
  return { col, row: Number(m[2]) };
}

export function colName(col: number): string {
  let s = "";
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
