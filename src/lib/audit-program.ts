import type { AuditStatus, AuditType } from "@prisma/client";
import { colName, splitRef, type ReadSheet } from "@/lib/xlsx-read";

/**
 * Auditprogramma: per onderdeel de minimale auditfrequentie; de planning komt uit de audits zelf (een audit dekt één of
 * meer onderdelen af) plus losse projecties ("x") per kwartaal. Pure functies, getest in audit-program.test.ts.
 */

export const FREQUENCY_OPTIONS: { months: number | null; label: string }[] = [
  { months: 12, label: "Elk jaar" },
  { months: 18, label: "Elke 1,5 jaar" },
  { months: 24, label: "Elke 2 jaar" },
  { months: 36, label: "Elke 3 jaar" },
  { months: null, label: "Periodiek / geen vaste frequentie" },
];

export function frequencyLabel(months: number | null | undefined): string {
  return FREQUENCY_OPTIONS.find((o) => o.months === (months ?? null))?.label ?? `Elke ${months} maanden`;
}

/** "Elke 1,5 jaar" → 18, "Elk jaar" → 12, "Elke 2 jaar" → 24, "Periodiek" → null. */
export function parseFrequency(text: string | null | undefined): number | null {
  const t = (text ?? "").toLowerCase().replace(",", ".");
  if (/elk(e)? jaar|jaarlijks|1x per jaar/.test(t)) return 12;
  const m = /(\d+(?:\.\d+)?)\s*jaar/.exec(t);
  if (m) return Math.round(Number(m[1]) * 12);
  const mm = /(\d+)\s*maand/.exec(t);
  if (mm) return Number(mm[1]);
  return null;
}

export type Quarter = { year: number; quarter: number };
export const qIndex = (q: Quarter) => q.year * 4 + (q.quarter - 1);
export const fromIndex = (i: number): Quarter => ({ year: Math.floor(i / 4), quarter: (i % 4) + 1 });
export const quarterOf = (d: Date): Quarter => ({ year: d.getUTCFullYear(), quarter: Math.floor(d.getUTCMonth() / 3) + 1 });
export const quarterLabel = (q: Quarter) => `Q${q.quarter} ${q.year}`;
/** Planningsdatum voor een audit in een kwartaal: de 15e van de middelste maand. */
export const quarterMid = (q: Quarter) => new Date(Date.UTC(q.year, (q.quarter - 1) * 3 + 1, 15));

/** Eigen auditnummer uit een titel, bijv. "AUD-26-07" uit "Interne audit BRL SVMS-007 (AUD-26-01)". */
export function ownCode(title: string): string | null {
  return /\b((?:AUDI?|RIK)-\d{2}-\d{1,3})\b/i.exec(title)?.[1]?.toUpperCase() ?? null;
}

/**
 * Volgend eigen auditnummer voor een jaar, bijv. AUD-27-03 als AUD-27-01 en AUD-27-02 al in een titel staan. Zo krijgt elke
 * audit een uniek nummer (geen dubbele of verschoven nummers zoals in de oude Excel-planning).
 */
export function nextOwnCode(titles: string[], year: number, prefix = "AUD"): string {
  const yy = String(year % 100).padStart(2, "0");
  let max = 0;
  for (const t of titles) {
    const m = new RegExp(`^${prefix}-${yy}-(\\d{1,3})$`, "i").exec(ownCode(t) ?? "");
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${yy}-${String(max + 1).padStart(2, "0")}`;
}

export type ProgramAudit = { status: AuditStatus; plannedDate: Date; completedDate: Date | null };
export type CycleStateKind = "periodic" | "never" | "ok" | "planned" | "due-soon" | "overdue" | "planned-late";
export type CycleState = { kind: CycleStateKind; label: string; lastDone: Quarter | null; nextDue: Quarter | null; upcoming: Quarter | null };

/**
 * Staat van een onderdeel: laatste uitgevoerde audit, volgende uiterlijk (laatste + frequentie) en of er op tijd een audit
 * (of projectie) gepland staat. "Binnenkort" = uiterlijk binnen 2 kwartalen en nog niets gepland.
 */
export function cycleState(months: number | null, audits: ProgramAudit[], marks: Quarter[], today: Date): CycleState {
  const now = qIndex(quarterOf(today));
  const done = audits.filter((a) => a.status === "COMPLETED").map((a) => qIndex(quarterOf(a.completedDate ?? a.plannedDate)));
  const lastDoneI = done.length ? Math.max(...done) : null;
  const ahead = [
    ...audits.filter((a) => a.status === "PLANNED" || a.status === "IN_PROGRESS").map((a) => qIndex(quarterOf(a.plannedDate))),
    ...marks.map(qIndex),
  ].filter((i) => i >= now && (lastDoneI === null || i > lastDoneI));
  const upcomingI = ahead.length ? Math.min(...ahead) : null;
  const lastDone = lastDoneI === null ? null : fromIndex(lastDoneI);
  const upcoming = upcomingI === null ? null : fromIndex(upcomingI);
  if (!months) return { kind: "periodic", label: upcoming ? `Gepland ${quarterLabel(upcoming)}` : "Periodiek", lastDone, nextDue: null, upcoming };
  if (lastDoneI === null)
    return upcoming
      ? { kind: "planned", label: `Gepland ${quarterLabel(upcoming)}`, lastDone, nextDue: null, upcoming }
      : { kind: "never", label: "Nog niet geaudit", lastDone, nextDue: null, upcoming };
  const dueI = lastDoneI + Math.ceil(months / 3);
  const nextDue = fromIndex(dueI);
  if (upcomingI !== null)
    return upcomingI <= dueI
      ? { kind: "planned", label: `Gepland ${quarterLabel(upcoming!)}`, lastDone, nextDue, upcoming }
      : { kind: "planned-late", label: `Gepland ${quarterLabel(upcoming!)}, na ${quarterLabel(nextDue)}`, lastDone, nextDue, upcoming };
  if (dueI < now) return { kind: "overdue", label: `Te laat (uiterlijk ${quarterLabel(nextDue)})`, lastDone, nextDue, upcoming };
  if (dueI - now <= 2) return { kind: "due-soon", label: `Inplannen (uiterlijk ${quarterLabel(nextDue)})`, lastDone, nextDue, upcoming };
  return { kind: "ok", label: `Op schema (uiterlijk ${quarterLabel(nextDue)})`, lastDone, nextDue, upcoming };
}

export const CYCLE_STATE_CLASS: Record<CycleStateKind, string> = {
  periodic: "bg-neutral-100 text-neutral-600",
  never: "bg-amber-100 text-amber-900",
  ok: "bg-green-100 text-green-800",
  planned: "bg-sky-100 text-sky-900",
  "due-soon": "bg-amber-100 text-amber-900",
  overdue: "bg-red-100 text-red-800",
  "planned-late": "bg-amber-100 text-amber-900",
};

// ── Inlezen van het eigen auditprogramma (Excel) ─────────────

export type ImportCell = { year: number; quarter: number; token: string; done: boolean; external: boolean };
export type ImportItem = {
  group: string | null;
  name: string;
  frequencyMonths: number | null;
  auditor: string | null;
  kind: AuditType;
  focus: string | null;
  cells: ImportCell[];
};
export type ImportTeam = { columns: string[]; rows: { name: string; skills: string[] }[] };
export type ParsedProgram = {
  items: ImportItem[];
  rationale: string | null;
  team: ImportTeam | null;
  years: number[];
  warnings: string[];
};

const EXTERNAL_ORG = /normec|kiwa|sgs|ghijssens|dekra|t[uü]v|bsi|lrqa|bureau veritas|ntb|extern/i;
const PINK = /F78989|C00D0D/i;
const GREEN = /92D050|00B050/i;

/** Placeholder zonder echt nummer ("AUD-26-xx", "AUD-26-", "RIK-YY-xxx"): telt als projectie. */
export const isPlaceholder = (token: string) => /x{2,}$|-$|-YY-/i.test(token);

function sheetByName(sheets: ReadSheet[], re: RegExp) {
  return sheets.find((s) => re.test(s.name));
}

const val = (s: ReadSheet, col: number, row: number) => s.cells.get(`${colName(col)}${row}`);

function grid(s: ReadSheet) {
  let maxRow = 0;
  let maxCol = 0;
  for (const ref of s.cells.keys()) {
    const { col, row } = splitRef(ref);
    if (row > maxRow) maxRow = row;
    if (col > maxCol) maxCol = col;
  }
  return { maxRow, maxCol };
}

/**
 * Het auditprogramma uit Excel (zoals "Auditprogramma Rouwmaat Groep"): tabblad met per onderdeel de minimale
 * frequentie, de auditor en per jaar/kwartaal de audits (nummer; groene cel = afgerond, roze = extern, "x" = projectie);
 * kopjes zijn regels zonder frequentie. Daarnaast de onderbouwing van de frequentie, het auditteam (groen = competent)
 * en de auditmatrix (relevante paragrafen per afdeling → aandachtspunten).
 */
export function parseAuditProgramWorkbook(sheets: ReadSheet[]): ParsedProgram {
  const warnings: string[] = [];
  const plan =
    sheets.find((s) => [...s.cells.values()].some((c) => /^afdeling/i.test(c.value)) && /planning|programma/i.test(s.name)) ??
    sheets.find((s) => [...s.cells.values()].some((c) => /^afdeling/i.test(c.value)));
  if (!plan) throw new Error('Geen tabblad met de kolom "Afdeling/BU/onderdeel" gevonden.');
  const { maxRow, maxCol } = grid(plan);
  const cellAt = (col: number, row: number) => val(plan, col, row);
  const text = (col: number, row: number) => (cellAt(col, row)?.value ?? "").replace(/\s+/g, " ").trim();

  // Kopregel en kolommen per jaar/kwartaal.
  let header = 0;
  for (let r = 1; r <= Math.min(maxRow, 40) && !header; r++) if (/^afdeling/i.test(text(1, r))) header = r;
  const colYQ = new Map<number, { year: number; quarter: number }>();
  let year: number | null = null;
  for (let c = 2; c <= maxCol; c++) {
    const y = text(c, header);
    if (/^(19|20)\d{2}$/.test(y)) year = Number(y);
    else if (y) year = null; // bijv. "Legenda"
    let q: number | null = null;
    for (let r = header + 1; r <= header + 3 && q === null; r++) {
      const m = /^Q([1-4])$/i.exec(text(c, r));
      if (m) q = Number(m[1]);
    }
    if (year && q) colYQ.set(c, { year, quarter: q });
  }
  const freqCol = [...Array(Math.min(maxCol, 8)).keys()].map((i) => i + 1).find((c) => /frequentie/i.test(text(c, header))) ?? 3;
  const auditorCol = [...Array(Math.min(maxCol, 8)).keys()].map((i) => i + 1).find((c) => /auditor|organisatie/i.test(text(c, header))) ?? 4;

  const items: ImportItem[] = [];
  let group: string | null = null;
  for (let r = header + 1; r <= maxRow; r++) {
    const name = text(1, r);
    if (!name) continue;
    const cells: ImportCell[] = [];
    for (const [c, yq] of colYQ) {
      const cell = cellAt(c, r);
      if (!cell?.value.trim()) continue;
      const fill = cell.fill;
      const done = fill?.theme === 6 || (!!fill?.rgb && GREEN.test(fill.rgb));
      const external = !!fill?.rgb && PINK.test(fill.rgb);
      for (const token of cell.value.split(/[\s,;]+/).filter(Boolean))
        cells.push({ ...yq, token: token.toUpperCase() === "X" ? "x" : token.toUpperCase(), done, external });
    }
    const freqText = text(freqCol, r);
    if (!freqText && cells.length === 0) {
      group = name.replace(/\s+-\s+/g, " – ");
      continue;
    }
    const auditor = text(auditorCol, r).replace(/^-$/, "") || null;
    items.push({
      group,
      name,
      frequencyMonths: parseFrequency(freqText),
      auditor,
      kind: auditor && EXTERNAL_ORG.test(auditor) ? "EXTERNAL" : "INTERNAL",
      focus: null,
      cells,
    });
  }
  if (items.length === 0) warnings.push("Geen onderdelen gevonden onder de kopregel.");

  // Onderbouwing van de frequentie (tekstblad).
  const why = sheetByName(sheets, /afweging|frequentie|onderbouwing/i);
  let rationale: string | null = null;
  if (why) {
    const lines = [...why.cells.entries()]
      .map(([ref, c]) => ({ ...splitRef(ref), v: c.value.trim() }))
      .filter((x) => x.v)
      .sort((a, b) => a.row - b.row || a.col - b.col)
      .map((x) => x.v);
    rationale = lines.join("\n\n") || null;
  }

  // Auditteam en competenties (groene cel of "x" = competent).
  const teamSheet = sheetByName(sheets, /team|skills|competent/i);
  let team: ImportTeam | null = null;
  if (teamSheet) {
    const g = grid(teamSheet);
    const t = (c: number, r: number) => (val(teamSheet, c, r)?.value ?? "").trim();
    let hr = 0;
    for (let r = 1; r <= Math.min(g.maxRow, 10) && !hr; r++) if (/^(name|naam)$/i.test(t(1, r))) hr = r;
    if (hr) {
      const cols = [...Array(g.maxCol).keys()].map((i) => i + 1).filter((c) => c > 1 && t(c, hr));
      const columns = cols.map((c) => t(c, hr));
      const rows: ImportTeam["rows"] = [];
      for (let r = hr + 1; r <= g.maxRow; r++) {
        const name = t(1, r);
        if (!name) continue;
        const skills = cols
          .filter((c) => {
            const cell = val(teamSheet, c, r);
            return (!!cell?.fill?.rgb && GREEN.test(cell.fill.rgb)) || /^x$/i.test(cell?.value ?? "");
          })
          .map((c) => t(c, hr));
        rows.push({ name, skills });
      }
      team = { columns, rows };
    }
  }

  // Auditmatrix: relevante paragrafen per afdeling → aandachtspunten bij het onderdeel met dezelfde naam.
  const matrix = sheetByName(sheets, /matrix/i);
  if (matrix) {
    const g = grid(matrix);
    for (let r = 2; r <= g.maxRow; r++) {
      const unit = (val(matrix, 1, r)?.value ?? "").trim();
      const paragraphs = (val(matrix, 2, r)?.value ?? "").trim();
      if (!unit || !paragraphs) continue;
      const parts = unit
        .toLowerCase()
        .split(/\s*(?:&|\/|,| en )\s*/)
        .filter(Boolean);
      const hits = items.filter((i) => {
        const name = i.name.toLowerCase();
        const grp = (i.group ?? "").toLowerCase();
        return parts.some((p) => name === p || new RegExp(`(^|[\\s/])${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[\\s/])`).test(name) || grp.startsWith(p));
      });
      if (hits.length === 0) warnings.push(`Auditmatrix: "${unit}" niet gekoppeld aan een onderdeel (geen gelijke naam).`);
      for (const h of hits) h.focus = h.focus ? `${h.focus}\n${paragraphs}` : paragraphs;
    }
  }

  const years = [...new Set(items.flatMap((i) => i.cells.map((c) => c.year)))].sort();
  return { items, rationale, team, years, warnings };
}

// ── Tijdlijn (balkenplanning) ────────────────────────────────

export type SegmentKind = "covered" | "expiring" | "overdue" | "open";
export type TimelineSegment = { start: number; end: number; kind: SegmentKind }; // kwartaal-indexen, eind exclusief
export type TimelinePoint = { at: number; kind: "done" | "basis" | "planned" | "projection" };

/**
 * Balken voor één onderdeel binnen een venster [from, to) (kwartaal-indexen): na elke afgeronde audit is het onderdeel
 * afgedekt tot laatste + frequentie ("covered"; de laatste 2 kwartalen "expiring"); daarna tot de volgende afgeronde audit
 * een gat — in het verleden "overdue" (te laat), vanaf nu "open" (nog niet afgedekt). Zonder frequentie geen balken.
 */
export function timelineSegments(months: number | null, points: TimelinePoint[], now: number, from: number, to: number): TimelineSegment[] {
  if (!months) return [];
  const span = Math.max(1, Math.ceil(months / 3));
  const done = [...new Set(points.filter((p) => p.kind === "done" || p.kind === "basis").map((p) => p.at))].sort((a, b) => a - b);
  const raw: TimelineSegment[] = [];
  const gap = (start: number, end: number) => {
    if (end <= start) return;
    const split = Math.min(Math.max(now, start), end);
    if (split > start) raw.push({ start, end: split, kind: "overdue" });
    if (end > split) raw.push({ start: split, end, kind: "open" });
  };
  if (done.length === 0) gap(from, to);
  done.forEach((d, i) => {
    const next = done[i + 1] ?? Infinity;
    const due = d + span;
    const coverEnd = Math.min(due, next);
    const expireStart = Math.max(d, due - 2);
    if (Math.min(expireStart, coverEnd) > d) raw.push({ start: d, end: Math.min(expireStart, coverEnd), kind: "covered" });
    if (coverEnd > expireStart) raw.push({ start: expireStart, end: coverEnd, kind: "expiring" });
    if (next > due) gap(due, next === Infinity ? Math.max(to, due) : next);
  });
  return raw.map((s) => ({ ...s, start: Math.max(s.start, from), end: Math.min(s.end, to) })).filter((s) => s.end > s.start);
}

/**
 * Basis van een audit die meerdere onderdelen/locaties afdekt: het kwartaal van het onderdeel dat het langst geleden is
 * geaudit (de zwakste schakel). Zonder onderdelen undefined; is één onderdeel nog nooit geaudit, dan null.
 */
export function weakestUnit<T extends { last: Quarter | null }>(units: T[]): { unit: T; at: number } | null | undefined {
  if (!units.length) return undefined;
  if (units.some((u) => !u.last)) return null;
  return units.map((u) => ({ unit: u, at: qIndex(u.last!) })).reduce((a, b) => (b.at < a.at ? b : a));
}

/** Hoe vaak een audit met deze frequentie in een cyclus van 3 jaar voorkomt (zonder frequentie: 1×). */
export const timesPerCycle = (months: number | null | undefined) => (months ? Math.max(1, Math.round(36 / months)) : 1);

/**
 * Geplande kwartalen (P/projecties) die nog open staan. Een audit van dit onderdeel (gepland of uitgevoerd) vervangt de
 * dichtstbijzijnde P in hetzelfde jaar, ook als de audit in een ander kwartaal valt. Wordt de audit geannuleerd of
 * losgekoppeld, dan staat de P er weer.
 */
export function openMarks<T extends Quarter>(marks: T[], audits: Quarter[]): T[] {
  const left = [...marks];
  for (const a of [...audits].sort((x, y) => qIndex(x) - qIndex(y))) {
    const same = left.filter((m) => m.year === a.year);
    if (!same.length) continue;
    const best = same.reduce((b, m) => (Math.abs(qIndex(m) - qIndex(a)) < Math.abs(qIndex(b) - qIndex(a)) ? m : b));
    left.splice(left.indexOf(best), 1);
  }
  return left;
}
