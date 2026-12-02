import type { QuestionAnswer } from "@prisma/client";
import { parseAnswer } from "@/lib/checklists";

/**
 * Auditverslag in Word (zoals de interne audit BRL SVMS-007) omzetten naar een checklist en een audit in de opzet van de app.
 * De browser zet het Word-bestand met mammoth om naar HTML en daarna naar eenvoudige blokken (koppen, alinea's, tabellen);
 * deze functie werkt alleen op die blokken en is daardoor zonder browser te testen.
 *
 * Herkend: tabellen met de kolommen Artikel | Auditvraag | Auditbewijs/Bevinding | Conclusie | Advies/Maatregel (kop erboven
 * = kopje van de vragen), de tabel met het auditplan (Onderwerp, Afdeling, Functionaris, Naam, Auditdatum), "Auditor:" en de
 * alinea's onder de vetgedrukte kopjes Doelstelling, Scope, Managementsamenvatting en Conclusie.
 */

export type DocBlock = { kind: "heading" | "label" | "para"; text: string } | { kind: "table"; rows: string[][] };

export type DocQuestion = {
  section: string | null;
  clause: string | null;
  question: string;
  notes: string | null;
  answer: QuestionAnswer;
  advice: string | null;
};

export type ParsedAuditDoc = {
  title: string;
  date: string | null; // jjjj-mm-dd
  auditor: string | null;
  auditee: string | null; // uit het auditplan: naam (functie)
  scope: string | null;
  conclusion: string | null;
  normHint: string | null; // bijv. "SVMS-007"
  questions: DocQuestion[];
  warnings: string[];
};

const clean = (s: string) =>
  s
    .replace(/[‐‑‒–]/g, (c) => (c === "–" ? "–" : "-"))
    .replace(/ /g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .trim();
const empty = (s: string | undefined) => !s || /^[-–—]?$/.test(s.trim());

const MONTHS = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];

/** "15-01-2026", "15-1-2026", "2026-01-15" of "14 januari 2026" → "2026-01-15". */
export function parseDocDate(text: string | null | undefined): string | null {
  const t = (text ?? "").trim().toLowerCase();
  let m = /(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  m = /(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return m[0];
  m = /(\d{1,2})\s+([a-z]+)\s+(\d{4})/.exec(t);
  if (m) {
    const month = MONTHS.indexOf(m[2]);
    if (month >= 0) return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  return null;
}

function columnIndex(header: string[], patterns: RegExp[], skip: number[] = []): number {
  return header.findIndex((h, i) => !skip.includes(i) && patterns.some((p) => p.test(h)));
}

function isQuestionTable(rows: string[][]): boolean {
  const h = (rows[0] ?? []).map((c) => c.toLowerCase());
  return h.some((c) => /auditvra|^vraag/.test(c)) && h.some((c) => /conclusie|oordeel|resultaat/.test(c));
}

function isPlanTable(rows: string[][]): boolean {
  const h = (rows[0] ?? []).map((c) => c.toLowerCase());
  return h.some((c) => c.startsWith("onderwerp")) && h.some((c) => /datum/.test(c));
}

export function parseAuditDocument(input: DocBlock[], fileName = ""): ParsedAuditDoc {
  const blocks = input.map((b) => (b.kind === "table" ? { ...b, rows: b.rows.map((r) => r.map(clean)) } : { ...b, text: clean(b.text) }));
  const warnings: string[] = [];
  const questions: DocQuestion[] = [];
  const texts: Record<string, string[]> = {};
  let label: string | null = null;
  let section: string | null = null;
  let auditor: string | null = null;
  let signedDate: string | null = null;
  const planLines: string[] = [];
  const planDates: string[] = [];
  const auditees: string[] = [];

  for (const b of blocks) {
    if (b.kind === "table") {
      label = null;
      if (isQuestionTable(b.rows)) {
        const h = b.rows[0].map((c) => c.toLowerCase());
        const question = columnIndex(h, [/auditvra|^vraag/]);
        const clause = columnIndex(h, [/^artikel|^nr|^eis|^par/], [question]);
        const answer = columnIndex(h, [/conclusie|oordeel|resultaat/], [question, clause]);
        const advice = columnIndex(h, [/advies|maatregel/], [question, clause, answer]);
        const notes = columnIndex(h, [/bewijs|bevinding/], [question, clause, answer, advice]);
        const ci = { clause, question, notes, answer, advice };
        for (const row of b.rows.slice(1)) {
          const q = row[ci.question];
          if (empty(q)) continue;
          const cell = (i: number) => (i >= 0 && !empty(row[i]) ? row[i] : null);
          const clause = cell(ci.clause)?.replace(/\.$/, "") ?? null;
          const answerText = cell(ci.answer);
          const answer = parseAnswer(answerText);
          if (answerText && answer === "NOT_ASSESSED")
            warnings.push(`Conclusie "${answerText}" bij ${clause ?? q.slice(0, 40)} niet herkend; staat op "nog niet beoordeeld".`);
          questions.push({ section, clause, question: q, notes: cell(ci.notes), answer, advice: cell(ci.advice) });
        }
      } else if (isPlanTable(b.rows)) {
        const h = b.rows[0].map((c) => c.toLowerCase());
        const dateCol = columnIndex(h, [/datum/]);
        const nameCol = columnIndex(h, [/^naam/]);
        const roleCol = columnIndex(h, [/functionaris|functie/]);
        for (const row of b.rows.slice(1)) {
          if (!row.some((c) => !empty(c))) continue;
          const parts = row.filter((c, i) => i !== dateCol && !empty(c));
          const d = parseDocDate(row[dateCol]);
          if (d) planDates.push(d);
          const who = nameCol >= 0 && !empty(row[nameCol]) ? row[nameCol] : null;
          const role = roleCol >= 0 && !empty(row[roleCol]) ? row[roleCol] : null;
          if (who || role) auditees.push(who && role ? `${who} (${role})` : (who ?? role)!);
          planLines.push(`${parts.join(" – ")}${row[dateCol] ? ` (${row[dateCol]})` : ""}`);
        }
      }
      continue;
    }
    const text = b.text;
    if (!text) continue;
    if (b.kind === "heading") {
      section = text;
      label = null;
      continue;
    }
    // "Auditor: …" en "Datum vaststelling: …" (vaak in één alinea met regeleinden).
    let consumed = false;
    for (const line of text.split("\n")) {
      const a = /^auditor(?:\(s\)|s)?\s*:\s*(.+)$/i.exec(line);
      if (a) {
        auditor = a[1].trim();
        consumed = true;
      }
      const d = /^datum(?: vaststelling)?\s*:\s*(.+)$/i.exec(line);
      if (d) {
        signedDate = parseDocDate(d[1]);
        consumed = true;
      }
    }
    if (consumed) continue;
    if (b.kind === "label") {
      const l = text.toLowerCase();
      label =
        /conclusie/.test(l) && !/samenvatting/.test(l)
          ? "conclusion"
          : /samenvatting/.test(l)
            ? "summary"
            : /^scope/.test(l)
              ? "scope"
              : /doelstelling/.test(l)
                ? "goal"
                : null;
      continue;
    }
    if (label && !/^tabel \d/i.test(text)) (texts[label] ??= []).push(text);
  }

  const all = blocks.map((b) => (b.kind === "table" ? b.rows.flat().join(" ") : b.text)).join(" ");
  const norm = /SVMS[- ]?0*(\d{3})/i.exec(all);
  const normHint = norm ? `SVMS-${norm[1]}` : null;
  const code = /(?<![A-Za-z])([A-Z]{2,5}-\d{2}-\d{2,3})(?!\d)/.exec(fileName)?.[1] ?? null;
  const title = `Interne audit ${normHint ? `BRL ${normHint}` : fileName.replace(/\.docx$/i, "").replace(/[_]+/g, " ")}${code ? ` (${code})` : ""}`.trim();

  const scope = [
    texts.scope?.join("\n\n"),
    texts.goal?.length ? `Doelstelling: ${texts.goal.join("\n\n")}` : null,
    planLines.length ? `Auditplan:\n${planLines.map((l) => `- ${l}`).join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
  const conclusion = [texts.summary?.join("\n\n"), texts.conclusion?.join("\n\n")].filter(Boolean).join("\n\n");
  if (questions.length === 0) warnings.push("Geen tabel met auditvragen gevonden (kolommen Auditvraag en Conclusie).");

  return {
    title,
    date: planDates.sort()[0] ?? signedDate,
    auditor,
    auditee: [...new Set(auditees)].join(", ") || null,
    scope: scope || null,
    conclusion: conclusion || null,
    normHint,
    questions,
    warnings,
  };
}

/** Minimale DOM-vorm (werkt met de DOMParser van de browser en met @xmldom in tests). */
type DomNode = { nodeType: number; nodeName: string; textContent: string | null; childNodes: ArrayLike<DomNode> };

const children = (n: DomNode) => Array.from(n.childNodes);
const tag = (n: DomNode) => n.nodeName.toLowerCase();

/** Tekst van een element met regeleinden voor <br> en tussen alinea's. */
function nodeText(n: DomNode): string {
  if (n.nodeType === 3) return n.textContent ?? "";
  if (n.nodeType !== 1) return "";
  const t = tag(n);
  if (t === "br") return "\n";
  const inner = children(n).map(nodeText).join("");
  return t === "p" || t === "li" || /^h[1-6]$/.test(t) ? `${inner}\n` : inner;
}

/** Alinea die alleen uit vette tekst bestaat (kopje zonder kopstijl, zoals "Conclusie"). */
function isBoldOnly(p: DomNode): boolean {
  const parts = children(p).filter((c) => !(c.nodeType === 3 && !(c.textContent ?? "").trim()) && tag(c) !== "br");
  return parts.length > 0 && parts.every((c) => c.nodeType === 1 && (tag(c) === "strong" || tag(c) === "b"));
}

/** HTML van mammoth (de body of een container) → blokken voor parseAuditDocument. */
export function htmlToBlocks(root: DomNode): DocBlock[] {
  const out: DocBlock[] = [];
  for (const n of children(root)) {
    if (n.nodeType !== 1) continue;
    const t = tag(n);
    if (t === "table") {
      const rows: string[][] = [];
      const walk = (x: DomNode) => {
        for (const c of children(x)) {
          if (c.nodeType !== 1) continue;
          if (tag(c) === "tr")
            rows.push(
              children(c)
                .filter((td) => td.nodeType === 1 && /^t[dh]$/.test(tag(td)))
                .map((td) => nodeText(td).trim()),
            );
          else if (tag(c) !== "table") walk(c);
        }
      };
      walk(n);
      out.push({ kind: "table", rows });
    } else if (/^h[1-6]$/.test(t)) out.push({ kind: "heading", text: nodeText(n).trim() });
    else if (t === "p") {
      const text = nodeText(n).trim();
      if (text) out.push({ kind: isBoldOnly(n) ? "label" : "para", text });
    } else if (t === "ul" || t === "ol") {
      const text = nodeText(n).trim();
      if (text) out.push({ kind: "para", text });
    } else out.push(...htmlToBlocks(n));
  }
  return out;
}
