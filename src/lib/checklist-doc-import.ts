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
 *
 * Daarnaast de rapporten van de interne audits ISO 9001/14001/VCA: tabellen Onderwerp | Auditbewijs/Bevinding | Referentie
 * (kolommen 9, 14, VCA) | Conclusie | Advies/Maatregel. Per regel worden de getoetste paragrafen uit de referentiekolommen
 * gehaald ("7.2", "10.3 H5", "H10" = hoofdstuk 10, "RIE" bij VCA = 2.1); die worden bij inlezen de getoetste paragrafen van de
 * audit (normdekking).
 */

export type DocBlock = { kind: "heading" | "label" | "para"; text: string } | { kind: "table"; rows: string[][] };

/** Getoetste paragraaf uit de referentiekolommen; een nummer zonder punt ("10", uit "H10") is een heel hoofdstuk. */
export type DocRef = { norm: "ISO 9001" | "ISO 14001" | "VCA"; clause: string };

export type DocQuestion = {
  section: string | null;
  clause: string | null;
  question: string;
  notes: string | null;
  answer: QuestionAnswer;
  advice: string | null;
  /** Alleen bij rapporten met referentiekolommen: de paragrafen bij deze regel. */
  refs?: DocRef[];
};

export type ParsedAuditDoc = {
  title: string;
  date: string | null; // jjjj-mm-dd
  auditor: string | null;
  auditee: string | null; // uit het auditplan: naam (functie)
  scope: string | null;
  conclusion: string | null;
  normHint: string | null; // bijv. "SVMS-007"
  code: string | null; // eigen auditnummer uit de bestandsnaam, bijv. "AUD-25-01"
  questions: DocQuestion[];
  /** Alle getoetste paragrafen uit de referentiekolommen (uniek), leeg bij een gewone vragenlijst. */
  coverage: DocRef[];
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

const REF_HEADERS: [DocRef["norm"], RegExp][] = [
  ["ISO 9001", /^(?:iso\s*)?9(?:001)?$/i],
  ["ISO 14001", /^(?:iso\s*)?14(?:001)?$/i],
  ["VCA", /^vca/i],
];

/** Tabel met referentiekolommen (9 | 14 | VCA) in één van de eerste kopregels: welke kopregels en welke kolom per norm. */
function referenceHeader(rows: string[][]): { headerRows: number; cols: { norm: DocRef["norm"]; col: number }[] } | null {
  for (let i = 0; i < Math.min(3, rows.length); i++) {
    const r = rows[i].map((c) => c.replace(/[*\s]+/g, " ").trim());
    const cols = REF_HEADERS.map(([norm, re]) => ({ norm, col: r.findIndex((c) => re.test(c)) })).filter((x) => x.col >= 0);
    if (cols.some((c) => c.norm === "ISO 9001") && cols.some((c) => c.norm === "ISO 14001")) return { headerRows: i + 1, cols };
  }
  return null;
}

/**
 * Paragrafen uit een referentiecel: "7.2", "4.4 8.5 7.1", "10.3H5" (= 10.3 en hoofdstuk 5), "H10" (hoofdstuk 10); bij VCA ook
 * "RIE"/"RI&E" (= 2.1). Een losse "x" (alleen aangekruist, zonder nummer) levert niets op.
 */
export function parseRefs(norm: DocRef["norm"], text: string): DocRef[] {
  const out: DocRef[] = [];
  const add = (clause: string | null) => {
    if (clause && !out.some((r) => r.clause === clause)) out.push({ norm, clause });
  };
  for (const m of text.matchAll(/RI&?E|H\s?(\d{1,2})(?![\d.])|(\d{1,2}(?:\.\d{1,2})*)(?![\d])/gi)) {
    if (/^ri/i.test(m[0])) add(norm === "VCA" ? "2.1" : null);
    else if (m[1]) add(m[1]);
    else if (m[2]) splitGlued(m[2]).forEach(add);
  }
  return out;
}

/**
 * Twee nummers die in Word zonder spatie aan elkaar staan uit elkaar halen: "1.31.4" → 1.3 en 1.4, "7.1.58.5" → 7.1.5 en
 * 8.5. Een deel van twee cijfers ná de eerste punt kan geen paragraaf zijn (die lopen tot 9); dan sluit het eerste cijfer het
 * nummer af en begint het tweede het volgende.
 */
function splitGlued(token: string): string[] {
  const out: string[] = [];
  let cur: string[] = [];
  for (const [i, seg] of token.split(".").entries()) {
    if (i > 0 && cur.length > 0 && seg.length === 2) {
      out.push([...cur, seg[0]].join("."));
      cur = [seg[1]];
    } else cur.push(seg);
  }
  if (cur.length) out.push(cur.join("."));
  return out;
}

/** Titel uit de bestandsnaam: "AUD-25-01_Rapportage_interne_audits_Transport_en_Milieutechniek_02-05-2025.docx" → "Transport en Milieutechniek". */
function subjectFromFile(fileName: string, code: string | null): string {
  return fileName
    .replace(/\.docx$/i, "")
    .replace(/^[0-9a-f]{8}-/i, "")
    .replace(code ?? "\u0000", "")
    .replace(/[_]+/g, " ")
    .replace(/\b(rapportage|interne?|audits?|verslag)\b/gi, "")
    .replace(/\b\d{1,2}-\d{1,2}-\d{4}\b|\b\d{4}-\d{2}(-\d{2})?\b/g, "")
    .replace(/\s+-\s+.*$/, "")
    .replace(/\s{2,}/g, " ")
    .replace(/^[\s–-]+|[\s–-]+$/g, "")
    .trim();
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
  let freeConclusions = 0;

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
      } else if (referenceHeader(b.rows)) {
        const ref = referenceHeader(b.rows)!;
        const head = b.rows[0].map((_, j) =>
          b.rows
            .slice(0, ref.headerRows)
            .map((r) => r[j] ?? "")
            .join(" ")
            .toLowerCase(),
        );
        const refCols = new Set(ref.cols.map((c) => c.col));
        const answerCol = columnIndex(head, [/conclusie|oordeel/], [...refCols]);
        const adviceCol = columnIndex(head, [/advies|maatregel/], [...refCols, answerCol]);
        const notesCol = columnIndex(head, [/bewijs|bevinding/], [0, ...refCols, answerCol, adviceCol]);
        for (const row of b.rows.slice(ref.headerRows)) {
          const topic = row[0] ?? "";
          if (/^(onderwerp|managementsysteem)\b/i.test(topic)) continue;
          const refs = ref.cols.flatMap((c) => parseRefs(c.norm, row[c.col] ?? ""));
          const cell = (i: number) => (i >= 0 && !empty(row[i]) ? row[i] : null);
          if (empty(topic) && !refs.length && !cell(notesCol)) continue;
          const answerText = cell(answerCol);
          const answer = parseAnswer(answerText);
          if (answerText && answer === "NOT_ASSESSED") freeConclusions++;
          questions.push({
            section,
            clause: refs.length
              ? refs
                  .map((r) => `${r.norm === "VCA" ? "VCA" : r.norm.replace("ISO ", "")} ${r.clause}`)
                  .join("; ")
                  .slice(0, 40)
              : null,
            question: empty(topic) ? "(zonder onderwerp)" : topic,
            notes: cell(notesCol),
            answer,
            advice: cell(adviceCol),
            refs,
          });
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
  const hasQuestionTable = questions.some((q) => !q.refs);
  const norm = /SVMS[- ]?0*(\d{3})/i.exec(all);
  // Een rapport met referentiekolommen (ISO/VCA) is geen SVMS-verslag, ook als "SVMS" ergens in de tekst staat.
  const normHint = norm && hasQuestionTable ? `SVMS-${norm[1]}` : null;
  const code = /(?<![A-Za-z])([A-Z]{2,5}-\d{2}-\d{2,3})(?!\d)/.exec(fileName)?.[1] ?? null;
  const coverage: DocRef[] = [];
  for (const q of questions) for (const r of q.refs ?? []) if (!coverage.some((c) => c.norm === r.norm && c.clause === r.clause)) coverage.push(r);
  const subject = normHint ? `BRL ${normHint}` : coverage.length ? subjectFromFile(fileName, code) : fileName.replace(/\.docx$/i, "").replace(/[_]+/g, " ");
  const title = `Interne audit ${subject}${code ? ` (${code})` : ""}`.trim();
  if (freeConclusions) warnings.push(`${freeConclusions} conclusies zijn vrije tekst; die regels staan op "nog niet beoordeeld" (geen bevinding).`);

  const scope = [
    texts.scope?.join("\n\n"),
    texts.goal?.length ? `Doelstelling: ${texts.goal.join("\n\n")}` : null,
    planLines.length ? `Auditplan:\n${planLines.map((l) => `- ${l}`).join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n\n");
  const conclusion = [texts.summary?.join("\n\n"), texts.conclusion?.join("\n\n")].filter(Boolean).join("\n\n");
  if (questions.length === 0)
    warnings.push("Geen tabel met auditvragen gevonden (kolommen Auditvraag en Conclusie, of Onderwerp met de referentiekolommen 9, 14 en VCA).");

  return {
    title,
    date: planDates.sort()[0] ?? signedDate,
    auditor,
    auditee: [...new Set(auditees)].join(", ") || null,
    scope: scope || null,
    conclusion: conclusion || null,
    normHint,
    code,
    questions,
    coverage,
    warnings,
  };
}

/** Minimale DOM-vorm (werkt met de DOMParser van de browser en met @xmldom in tests). */
type DomNode = {
  nodeType: number;
  nodeName: string;
  textContent: string | null;
  childNodes: ArrayLike<DomNode>;
  getAttribute?: (name: string) => string | null;
};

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
              // Samengevoegde cellen (colspan) worden aangevuld met lege cellen, zodat de kolommen onder elkaar blijven.
              children(c)
                .filter((td) => td.nodeType === 1 && /^t[dh]$/.test(tag(td)))
                .flatMap((td) => {
                  const span = Math.min(Math.max(Number(td.getAttribute?.("colspan")) || 1, 1), 20);
                  return [nodeText(td).trim(), ...Array<string>(span - 1).fill("")];
                }),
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
