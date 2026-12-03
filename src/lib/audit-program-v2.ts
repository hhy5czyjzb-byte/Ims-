import type { AuditType } from "@prisma/client";
import { colName, splitRef, type ReadSheet } from "@/lib/xlsx-read";
import { isPlaceholder, type Quarter } from "@/lib/audit-program";
import { editionIn, type Edition } from "@/lib/norm-versions";

/**
 * Het nieuwe, eenvoudige auditprogramma (zoals "Auditprogramma Rouwmaat Groep 2027–2029"): per audit een code (S, V,
 * P1…, B1…, E1…), de onderdelen/locaties die hij afdekt, normen, basis (laatst uitgevoerd) en per kwartaal P (gepland /
 * projectie) of U (uitgevoerd). Daarnaast de tabbladen Onderdelen (laatst geaudit per onderdeel/locatie), Normdekking
 * (welke paragraaf in welke audit), Uitgevoerde audits en Toelichting. Puur, getest in audit-program-v2.test.ts.
 */

export type V2Cell = { year: number; quarter: number; mark: "P" | "U" };
export type V2Item = {
  code: string;
  name: string;
  group: string | null;
  soort: string | null;
  units: string | null;
  norms: string | null;
  lastDone: string | null;
  focus: string | null;
  auditor: string | null;
  notes: string | null;
  kind: AuditType;
  frequencyMonths: number | null;
  cells: V2Cell[];
  /** Auditnummers uit "Auditnummer(s)" met het jaar erachter, bijv. "AUD-26-12 (2026)". */
  auditCodes: { code: string; year: number | null }[];
  /** Auditnummers uit de basis (laatst uitgevoerd) die bij deze audit horen, met kwartaal als dat erbij staat. */
  basisCodes: { code: string; quarter: Quarter | null }[];
};
export type V2Unit = {
  group: string | null;
  name: string;
  norms: string | null;
  itemCode: string | null;
  last: Quarter | null;
  lastAudit: string | null;
  source: string | null;
};
export type V2Executed = { code: string; date: string | null; month: { year: number; month: number } | null; subject: string | null; units: string | null };
export type V2CoverageRow = {
  norm: string;
  clause: string;
  title: string;
  note: string | null;
  audits: string[];
  items: string[];
  /** Editie volgens de tussenkop erboven, bijv. "ISO 9001:2026" → "2026"; null = niet vermeld. */
  edition: Edition | null;
};
export type ParsedProgramV2 = {
  format: "v2";
  title: string | null;
  items: V2Item[];
  units: V2Unit[];
  executed: V2Executed[];
  coverage: V2CoverageRow[];
  rationale: string | null;
  years: number[];
  warnings: string[];
};

const CODE_RE = /\b((?:AUDI?|RIK)-\d{2}-[0-9A-Za-z]{1,3})\b/gi;
const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mrt: 3,
  maa: 3,
  apr: 4,
  mei: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  okt: 10,
  nov: 11,
  dec: 12,
};

const text = (s: ReadSheet, col: number, row: number) => (s.cells.get(`${colName(col)}${row}`)?.value ?? "").trim();
const orNull = (v: string) => v.trim() || null;

function bounds(s: ReadSheet) {
  let maxRow = 0;
  let maxCol = 0;
  for (const ref of s.cells.keys()) {
    const { col, row } = splitRef(ref);
    maxRow = Math.max(maxRow, row);
    maxCol = Math.max(maxCol, col);
  }
  return { maxRow, maxCol };
}

/** Het programma-tabblad: kopregel met "Code" en "Audit" in de eerste twee kolommen. */
function findProgramSheet(sheets: ReadSheet[]) {
  for (const s of sheets) {
    const { maxRow } = bounds(s);
    for (let r = 1; r <= Math.min(maxRow, 20); r++) if (/^code$/i.test(text(s, 1, r)) && /^audit$/i.test(text(s, 2, r))) return { sheet: s, headerRow: r };
  }
  return null;
}

export function isProgramV2(sheets: ReadSheet[]): boolean {
  return findProgramSheet(sheets) !== null;
}

/** "(okt 2025)", "(Q4 2025)", "(2025)", "Q2 2026" → kwartaal; alleen een jaar → null (onbekend kwartaal). */
export function quarterFromText(t: string): Quarter | null {
  const q = /\bQ([1-4])\s*(20\d{2})\b/i.exec(t);
  if (q) return { year: Number(q[2]), quarter: Number(q[1]) };
  const m = /\b([a-z]{3})[a-z]*\.?\s+(20\d{2})\b/i.exec(t);
  if (m && MONTHS[m[1].toLowerCase()]) return { year: Number(m[2]), quarter: Math.floor((MONTHS[m[1].toLowerCase()] - 1) / 3) + 1 };
  return null;
}

/** "02-05-2025" → 2025-05; "dec 2026" → 2026-12. */
export function monthFromText(t: string): { year: number; month: number } | null {
  const d = /\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})\b/.exec(t);
  if (d) return { year: Number(d[3]), month: Number(d[2]) };
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(t);
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]) };
  const m = /\b([a-z]{3})[a-z]*\.?\s+(20\d{2})\b/i.exec(t);
  if (m && MONTHS[m[1].toLowerCase()]) return { year: Number(m[2]), month: MONTHS[m[1].toLowerCase()] };
  // Excel-serienummer
  if (/^\d{5}(\.\d+)?$/.test(t.trim())) {
    const date = new Date(Date.UTC(1899, 11, 30) + Number(t) * 86_400_000);
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
  }
  return null;
}

/** Jaar uit een auditnummer: AUD-26-12 → 2026. */
export const codeYear = (code: string) => 2000 + Number(/-(\d{2})-/.exec(code)?.[1] ?? 0);

/** Auditnummers in een tekst met het kwartaal erachter ("AUD-25-04 (aug 2025)"); placeholders ("AUD-26-xx") overgeslagen. */
export function codesInText(t: string): { code: string; quarter: Quarter | null; year: number | null; segment: string }[] {
  const out: { code: string; quarter: Quarter | null; year: number | null; segment: string }[] = [];
  for (const segment of t.split(/[;\n]/)) {
    for (const m of segment.matchAll(CODE_RE)) {
      const code = m[1].toUpperCase();
      if (isPlaceholder(code) || !/-\d{2}-\d{1,3}$/.test(code)) continue;
      const after = segment.slice((m.index ?? 0) + m[0].length);
      const paren = /^\s*\(([^)]*)\)/.exec(after)?.[1] ?? "";
      const year = /\b(20\d{2})\b/.exec(paren)?.[1];
      out.push({ code, quarter: quarterFromText(paren), year: year ? Number(year) : null, segment: segment.trim() });
    }
  }
  return out;
}

/** Een basis-segment dat niet over deze audit zelf gaat ("extern AUD-26-08", "oude planning …"). */
const NOT_OWN = /extern|oude planning|niet uitgevoerd|geen interne/i;

const FREQS = [12, 18, 24, 36];
function frequencyFor(soort: string, group: string | null, cells: V2Cell[], futureYears: number[]): number | null {
  if (/jaarlijks|extern/i.test(soort) || /^C\b|extern/i.test(group ?? "")) return 12;
  const n = cells.filter((c) => futureYears.includes(c.year)).length;
  if (!futureYears.length || n === 0) return /proces|locatie/i.test(soort) ? 36 : null;
  const months = (futureYears.length * 12) / n;
  return FREQS.reduce((best, f) => (Math.abs(f - months) < Math.abs(best - months) ? f : best), 12);
}

/** Kopje "A. Intern – ISO 9001, ISO 14001 en VCA**: 5 audits per jaar (…)" → "A. Intern – ISO 9001, ISO 14001 en VCA**". */
export function groupName(t: string): string {
  return t
    .split(":")[0]
    .replace(/\s*\(.*$/, "")
    .trim();
}

function parseProgram(s: ReadSheet, headerRow: number, warnings: string[]) {
  const { maxRow, maxCol } = bounds(s);
  // Kolommen op de kopteksten; jaren en kwartalen in de kopregel en de regel eronder.
  const col: Record<string, number> = {};
  const quarters: { col: number; year: number; quarter: number; current: boolean }[] = [];
  let year: number | null = null;
  let current = false;
  for (let c = 1; c <= maxCol; c++) {
    const h = text(s, c, headerRow).toLowerCase();
    const y = /^(20\d{2})/.exec(h);
    if (y) {
      year = Number(y[1]);
      current = /lopend/.test(h);
    } else if (h) year = null;
    const q = /^q([1-4])$/i.exec(text(s, c, headerRow + 1));
    if (q && year) {
      quarters.push({ col: c, year, quarter: Number(q[1]), current });
      continue;
    }
    if (!h) continue;
    if (/^code$/.test(h)) col.code = c;
    else if (/^audit$/.test(h)) col.name = c;
    else if (/^soort/.test(h)) col.soort = c;
    else if (/onderde|locatie/.test(h)) col.units = c;
    else if (/^norm/.test(h)) col.norms = c;
    else if (/laatst|basis/.test(h)) col.lastDone = c;
    else if (/^focus|aandacht/.test(h)) col.focus = c;
    else if (/auditor|uitvoerder/.test(h)) col.auditor = c;
    else if (/auditnummer/.test(h)) col.numbers = c;
    else if (/opmerking/.test(h)) col.notes = c;
  }
  const years = [...new Set(quarters.map((q) => q.year))].sort();
  const futureYears = [...new Set(quarters.filter((q) => !q.current).map((q) => q.year))];
  if (!quarters.length) warnings.push("Geen jaren en kwartalen gevonden in de kopregel van het programma.");

  const items: V2Item[] = [];
  let group: string | null = null;
  for (let r = headerRow + 2; r <= maxRow; r++) {
    const a = text(s, col.code ?? 1, r);
    const b = text(s, col.name ?? 2, r);
    if (!a) continue;
    if (/^legenda$/i.test(a) || /^aantal|^waarvan/i.test(a)) break;
    if (!b) {
      // Kopje (A., B., C. …): een regel met alleen tekst in de eerste kolom.
      if (a.length > 3) group = groupName(a);
      continue;
    }
    if (!/^[A-Z]{1,3}\d{0,2}$/.test(a)) continue;
    const soort = col.soort ? text(s, col.soort, r) : "";
    const cells: V2Cell[] = [];
    for (const q of quarters) {
      const v = text(s, q.col, r).toUpperCase();
      if (v === "P" || v === "U") cells.push({ year: q.year, quarter: q.quarter, mark: v });
    }
    const lastDone = col.lastDone ? orNull(text(s, col.lastDone, r)) : null;
    const auditor = col.auditor ? orNull(text(s, col.auditor, r)) : null;
    const isExternal = /extern/i.test(soort) || /extern/i.test(group ?? "");
    items.push({
      code: a,
      name: b,
      group,
      soort: orNull(soort),
      units: col.units ? orNull(text(s, col.units, r)) : null,
      norms: col.norms ? orNull(text(s, col.norms, r)) : null,
      lastDone,
      focus: col.focus ? orNull(text(s, col.focus, r)) : null,
      auditor,
      notes: col.notes ? orNull(text(s, col.notes, r)) : null,
      kind: isExternal ? "EXTERNAL" : "INTERNAL",
      frequencyMonths: frequencyFor(soort, group, cells, futureYears),
      cells,
      auditCodes: col.numbers ? codesInText(text(s, col.numbers, r)).map((c) => ({ code: c.code, year: c.year ?? codeYear(c.code) })) : [],
      basisCodes: lastDone
        ? codesInText(lastDone)
            .filter((c) => !NOT_OWN.test(c.segment))
            .map((c) => ({ code: c.code, quarter: c.quarter }))
        : [],
    });
  }
  return { items, years };
}

function findHeader(s: ReadSheet, test: (cells: string[]) => boolean, maxCol = 40) {
  const { maxRow } = bounds(s);
  for (let r = 1; r <= Math.min(maxRow, 30); r++) {
    const cells = Array.from({ length: maxCol }, (_, i) => text(s, i + 1, r).toLowerCase());
    if (test(cells)) return { row: r, cells };
  }
  return null;
}

function parseUnits(s: ReadSheet): V2Unit[] {
  const h = findHeader(s, (c) => c.some((x) => /^bedrijfsonderdeel/.test(x)) && c.some((x) => /laatst geaudit/.test(x)));
  if (!h) return [];
  const at = (re: RegExp) => h.cells.findIndex((x) => re.test(x)) + 1;
  const c = {
    group: at(/^bedrijfsonderdeel/),
    name: at(/onderdeel \/ locatie|^onderdeel|locatie/),
    norms: at(/^normen?$/),
    last: at(/laatst geaudit/),
    audit: at(/^auditnr|auditnummer/),
    source: at(/^bron$/),
    item: at(/nieuw programma|audit in programma/),
  };
  const { maxRow } = bounds(s);
  const out: V2Unit[] = [];
  for (let r = h.row + 1; r <= maxRow; r++) {
    const name = c.name ? text(s, c.name, r) : "";
    const group = c.group ? text(s, c.group, r) : "";
    if (!name || !group) continue;
    const lastText = c.last ? text(s, c.last, r) : "";
    const audit = c.audit ? text(s, c.audit, r) : "";
    const item = c.item ? text(s, c.item, r) : "";
    out.push({
      group: orNull(group),
      name,
      norms: c.norms ? orNull(text(s, c.norms, r)) : null,
      itemCode: /^([A-Z]{1,3}\d{0,2})\b/.exec(item)?.[1] ?? null,
      last: quarterFromText(lastText),
      lastAudit: /^(?:AUDI?|RIK)-\d{2}-\d{1,3}$/i.test(audit) ? audit.toUpperCase() : null,
      source: c.source ? orNull(text(s, c.source, r)) : null,
    });
  }
  return out;
}

function parseExecuted(s: ReadSheet): V2Executed[] {
  const h = findHeader(s, (c) => c.some((x) => /^auditnr/.test(x)) && c.some((x) => /^datum/.test(x)));
  if (!h) return [];
  const at = (re: RegExp) => h.cells.findIndex((x) => re.test(x)) + 1;
  const c = { code: at(/^auditnr/), date: at(/^datum/), subject: at(/onderwerp|scope/), units: at(/^onderdelen/) };
  const { maxRow } = bounds(s);
  const out: V2Executed[] = [];
  for (let r = h.row + 1; r <= maxRow; r++) {
    const code = text(s, c.code, r).toUpperCase();
    if (!/^(?:AUDI?|RIK)-\d{2}-\d{1,3}$/.test(code)) continue;
    const date = text(s, c.date, r);
    out.push({
      code,
      date: orNull(date),
      month: monthFromText(date),
      subject: c.subject ? orNull(text(s, c.subject, r)) : null,
      units: c.units ? orNull(text(s, c.units, r)) : null,
    });
  }
  return out;
}

function parseCoverage(s: ReadSheet, itemCodes: Set<string>): V2CoverageRow[] {
  const h = findHeader(s, (c) => c[0] === "norm" && /^par/.test(c[1] ?? ""), 60);
  if (!h) return [];
  const auditCols: { col: number; code: string }[] = [];
  const itemCols: { col: number; code: string }[] = [];
  const { maxRow, maxCol } = bounds(s);
  for (let c = 3; c <= maxCol; c++) {
    const v = text(s, c, h.row);
    if (/^(?:AUDI?|RIK)-\d{2}-\d{1,3}$/i.test(v)) auditCols.push({ col: c, code: v.toUpperCase() });
    else if (itemCodes.has(v)) itemCols.push({ col: c, code: v });
  }
  const noteCol = h.cells.findIndex((x) => /^opmerking/.test(x)) + 1;
  const titleCol = h.cells.findIndex((x) => /^onderwerp/.test(x)) + 1 || 3;
  const out: V2CoverageRow[] = [];
  let edition: Edition | null = null;
  for (let r = h.row + 1; r <= maxRow; r++) {
    const norm = text(s, 1, r);
    const clause = text(s, 2, r);
    // Tussenkop zoals "ISO 9001:2026 (…)": de editie geldt voor de regels eronder (tot de volgende tussenkop).
    if (norm && !clause) {
      edition = editionIn(norm);
      continue;
    }
    if (!norm || !/^\d+(\.\d+)*$/.test(clause)) continue;
    const x = (c: number) => /^x$/i.test(text(s, c, r));
    out.push({
      norm,
      clause,
      title: text(s, titleCol, r) || clause,
      note: noteCol ? orNull(text(s, noteCol, r)) : null,
      audits: auditCols.filter((a) => x(a.col)).map((a) => a.code),
      items: itemCols.filter((a) => x(a.col)).map((a) => a.code),
      edition: edition && editionIn(`${norm}:${edition}`) ? edition : null,
    });
  }
  return out;
}

function parseRationale(s: ReadSheet): string | null {
  const { maxRow, maxCol } = bounds(s);
  const lines: string[] = [];
  for (let r = 1; r <= maxRow; r++) {
    const line = Array.from({ length: maxCol }, (_, i) => text(s, i + 1, r))
      .filter(Boolean)
      .join(" ");
    lines.push(line);
  }
  // Elke regel een alinea; de titel (eerste regel) weglaten.
  const blocks = lines.filter(Boolean);
  if (blocks.length && /^toelichting/i.test(blocks[0])) blocks.shift();
  return blocks.length ? blocks.join("\n\n") : null;
}

export function parseProgramV2(sheets: ReadSheet[]): ParsedProgramV2 {
  const warnings: string[] = [];
  const found = findProgramSheet(sheets);
  if (!found) throw new Error("Geen tabblad met de kolommen Code en Audit gevonden.");
  const title = text(found.sheet, 1, 1) || null;
  const { items, years } = parseProgram(found.sheet, found.headerRow, warnings);
  const codes = new Set(items.map((i) => i.code));
  const unitSheet = sheets.find((s) => /onderdelen|locaties/i.test(s.name));
  const execSheet = sheets.find((s) => /uitgevoerd/i.test(s.name));
  const covSheet = sheets.find((s) => /normdekking|dekking/i.test(s.name));
  const ratSheet = sheets.find((s) => /toelichting|uitleg/i.test(s.name));
  const units = unitSheet ? parseUnits(unitSheet) : [];
  for (const u of units) if (u.itemCode && !codes.has(u.itemCode)) warnings.push(`Onderdeel "${u.name}": audit ${u.itemCode} staat niet in het programma.`);
  const dupes = items.map((i) => i.code).filter((c, i, a) => a.indexOf(c) !== i);
  if (dupes.length) warnings.push(`Dubbele codes in het programma: ${[...new Set(dupes)].join(", ")}.`);
  return {
    format: "v2",
    title,
    items,
    units,
    executed: execSheet ? parseExecuted(execSheet) : [],
    coverage: covSheet ? parseCoverage(covSheet, codes) : [],
    rationale: ratSheet ? parseRationale(ratSheet) : null,
    years,
    warnings,
  };
}
