import type { FindingClass, QuestionAnswer } from "@prisma/client";

/**
 * Eigen checklists (vragenlijsten) voor audits: pure hulpfuncties (getest in checklists.test.ts).
 */

export type QuestionInput = { section: string | null; clause: string | null; question: string; guidance: string | null };

/** Een artikel- of paragraafnummer vooraan een regel: "2.1.3", "4", "5.", "1.A.1-1", "H3". */
const CLAUSE = /^((?:\d+[A-Za-z]?(?:[.\-]\w+)*\.?)|(?:[A-Z]{1,2}\d+(?:\.\d+)*))\s+(.+)$/;

/**
 * Vragen uit geplakte tekst (bijv. uit Word of Excel):
 * - elke regel is een vraag; lege regels worden overgeslagen;
 * - een regel die met "#" begint, of die eindigt op ":" zonder vraagteken, is een kopje voor de vragen eronder;
 * - met tabs (geplakt uit Excel): kolommen [nr], vraag, [wat bekijken] — of [kopje], nr, vraag, wat bekijken bij 4 kolommen;
 * - een nummer vooraan ("2.1.3 Is er …") wordt het artikel.
 */
export function parsePastedQuestions(text: string): QuestionInput[] {
  const out: QuestionInput[] = [];
  let section: string | null = null;
  for (const raw of text.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (raw.includes("\t")) {
      const cells = raw.split("\t").map((c) => c.trim());
      while (cells.length && !cells[cells.length - 1]) cells.pop();
      if (!cells.some(Boolean)) continue;
      let [sec, clause, question, guidance]: (string | undefined)[] = [];
      if (cells.length >= 4) [sec, clause, question, guidance] = cells;
      else if (cells.length === 3) {
        // nr | vraag | bewijs, of vraag | bewijs | (leeg)
        if (CLAUSE.test(`${cells[0]} x`) && cells[0].length <= 15) [clause, question, guidance] = cells;
        else [question, guidance] = cells;
      } else if (cells.length === 2) {
        if (CLAUSE.test(`${cells[0]} x`) && cells[0].length <= 15) [clause, question] = cells;
        else [question, guidance] = cells;
      } else question = cells[0];
      if (sec) section = sec;
      if (!question) {
        if (clause && !question) continue;
        continue;
      }
      // Kopregel uit Excel overslaan.
      if (out.length === 0 && /^(audit)?(vraag|vragen)(\s*\(.*\))?$/i.test(question)) continue;
      out.push({ section, clause: clause || null, question, guidance: guidance || null });
      continue;
    }
    if (line.startsWith("#")) {
      section = line.replace(/^#+\s*/, "") || null;
      continue;
    }
    if (line.endsWith(":") && !line.includes("?")) {
      section = line.slice(0, -1).trim() || null;
      continue;
    }
    const m = CLAUSE.exec(line);
    if (m && m[1].length <= 15) out.push({ section, clause: m[1].replace(/\.$/, ""), question: m[2].trim(), guidance: null });
    else out.push({ section, clause: null, question: line, guidance: null });
  }
  return out;
}

/** Voorgestelde classificatie van een bevinding bij een antwoord: deels = observatie / verbeterpunt, niet = minor. */
export function findingClassFor(answer: QuestionAnswer): FindingClass | null {
  if (answer === "PARTLY") return "OBSERVATION";
  if (answer === "NO") return "MINOR";
  return null;
}

/** Voortgang van een vragenlijst: beoordeeld (alles behalve 'nog niet beoordeeld') en per antwoord. */
export function questionStats(answers: QuestionAnswer[]) {
  const count = (a: QuestionAnswer) => answers.filter((x) => x === a).length;
  return {
    total: answers.length,
    assessed: answers.filter((a) => a !== "NOT_ASSESSED").length,
    yes: count("YES"),
    partly: count("PARTLY"),
    no: count("NO"),
    na: count("NOT_APPLICABLE"),
  };
}

/** Vragen gegroepeerd per kopje, in volgorde van voorkomen. */
export function groupBySection<T extends { section: string | null }>(list: T[]): { section: string | null; items: T[] }[] {
  const groups: { section: string | null; items: T[] }[] = [];
  for (const q of list) {
    const last = groups[groups.length - 1];
    if (last && last.section === (q.section ?? null)) last.items.push(q);
    else groups.push({ section: q.section ?? null, items: [q] });
  }
  return groups;
}

/** Antwoord herkennen uit tekst ("Voldoet", "Voldoet deels", "Voldoet niet", "N.v.t.", "Goed", "Ja", "Nee", …). */
export function parseAnswer(text: string | null | undefined): QuestionAnswer {
  const t = (text ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  if (!t || t === "-" || t === "–") return "NOT_ASSESSED";
  if (/^(n\.?v\.?t\.?|niet van toepassing|nvt)/.test(t)) return "NOT_APPLICABLE";
  if (/deels|gedeeltelijk|ofi|verbeter|observatie/.test(t)) return "PARTLY";
  if (/voldoet niet|niet conform|afwijking|^nee\b|^nc\b|^minor|^major|^nok/.test(t)) return "NO";
  if (/^(voldoet|conform|goed|ja|ok|akkoord)/.test(t)) return "YES";
  return "NOT_ASSESSED";
}

export type GridRow = { clause?: string | null; question?: string; guidance?: string | null; notes?: string | null; advice?: string | null; answer?: string };

/**
 * De vragentabel als invulraster (zoals Excel): leest alle velden uit het formulier.
 * - `clause_<id>`, `question_<id>`, `guidance_<id>`, `notes_<id>`, `advice_<id>`, `answer_<id>`: bestaande vragen;
 * - `section__<id>,<id>,…`: kopje van een groep vragen (wijzigen = alle vragen in die groep);
 * - `new_section` + `new_clause_<n>`, `new_question_<n>`, `new_guidance_<n>`: nieuwe vragen (alleen als de vraag is ingevuld).
 * Een leeggemaakte vraagtekst wordt genegeerd (verwijderen gaat met de knop ✕).
 */
export function parseQuestionGrid(entries: Iterable<[string, FormDataEntryValue]>) {
  const rows = new Map<string, GridRow>();
  const sections: { ids: string[]; section: string | null }[] = [];
  const fresh = new Map<string, { clause: string | null; question: string; guidance: string | null }>();
  let newSection: string | null = null;
  const val = (v: FormDataEntryValue) => (typeof v === "string" ? v.trim().slice(0, 10_000) : "");
  for (const [key, raw] of entries) {
    const v = val(raw);
    if (key === "new_section") {
      newSection = v || null;
      continue;
    }
    if (key.startsWith("section__")) {
      sections.push({ ids: key.slice(9).split(",").filter(Boolean), section: v || null });
      continue;
    }
    const n = /^new_(clause|question|guidance)_(\d+)$/.exec(key);
    if (n) {
      const r = fresh.get(n[2]) ?? { clause: null, question: "", guidance: null };
      if (n[1] === "question") r.question = v;
      else r[n[1] as "clause" | "guidance"] = v || null;
      fresh.set(n[2], r);
      continue;
    }
    const m = /^(clause|question|guidance|notes|advice|answer)_(.+)$/.exec(key);
    if (!m) continue;
    const r = rows.get(m[2]) ?? {};
    if (m[1] === "question" || m[1] === "answer") r[m[1]] = v;
    else r[m[1] as "clause" | "guidance" | "notes" | "advice"] = v || null;
    rows.set(m[2], r);
  }
  const newRows: QuestionInput[] = [...fresh.values()]
    .filter((r) => r.question)
    .map((r) => ({ section: newSection, clause: r.clause, question: r.question.slice(0, 5000), guidance: r.guidance }));
  return { rows, sections, newRows };
}
