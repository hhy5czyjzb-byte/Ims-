/**
 * Inlezen van een interne audit CO2-prestatieladder (handboek 4.0) uit Excel (tabbladen "Algemeen", "Deel 1" en "Deel 2").
 * Puur: werkt op de rijen zoals read-excel-file ze geeft, zodat het in de browser draait en te testen is.
 *
 * Omgezet naar de opzet van de app (die verandert niet): de eisen worden normeisen bij de norm CO2-prestatieladder (boom:
 * Deel 1 / Deel 2 → Invalshoek → eis → deel-eis), elke beoordeelde eis een checklistregel (Goed = conform, anders
 * bevinding), een afwijking een major/minor, een observatie of verbetermogelijkheid een "Observatie / verbeterpunt"
 * (verbetermogelijkheid met die tekst ervoor), en een corrigerende maatregel uit Deel 2 een actie bij die bevinding. De
 * puntenscores uit Deel 2 worden niet overgenomen; de auditee staat in de scope.
 */
import type { Cell, Rows } from "@/lib/co2-workbook";

export type ImportClass = "MAJOR" | "MINOR" | "OBSERVATION";
export type ImportResult = "CONFORM" | "FINDING" | "NOT_ASSESSED" | "NOT_APPLICABLE";

export type AuditImportRequirement = { clause: string; title: string; description: string | null; parentClause: string | null; sortOrder: number };
export type AuditImportItem = {
  clause: string;
  result: ImportResult;
  notes: string | null;
  finding: { classification: ImportClass; description: string } | null;
  action: { title: string; owner: string | null; done: boolean; planning: string | null } | null;
};
export type ParsedAuditWorkbook = {
  title: string;
  date: string | null; // jjjj-mm-dd
  auditor: string | null;
  auditee: string | null;
  scope: string | null;
  conclusion: string | null;
  requirements: AuditImportRequirement[];
  items: AuditImportItem[];
  warnings: string[];
};

const text = (v: Cell): string => {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).trim();
};
const norm = (v: Cell) => text(v).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ");

/** Datum uit een cel: Excel-datum, "2026-10-08" of "8-10-2026". */
export function parseDateCell(v: Cell): string | null {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10);
  const t = text(v);
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(t);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/** Korte titel uit een (lange) omschrijving: eerste regel, zo nodig afgebroken op een woordgrens. */
export function shortTitle(full: string, max = 160): string {
  const first =
    full
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  if (first.length <= max) return first.replace(/[:;]$/, "");
  const cut = first.slice(0, max - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).replace(/[,;:]$/, "")}…`;
}

/**
 * Soort bevinding (+ type afwijking) → classificatie van de app; "Goed" = geen bevinding. Een verbetermogelijkheid wordt een
 * observatie / verbeterpunt met `prefix` "Verbetermogelijkheid: " voor de tekst.
 */
export function classify(type: string, deviation: string): { result: ImportResult; classification: ImportClass | null; prefix?: string } {
  const t = norm(type);
  if (!t) return { result: "NOT_ASSESSED", classification: null };
  if (t === "goed" || t === "conform") return { result: "CONFORM", classification: null };
  if (/n\.?v\.?t|niet van toepassing/.test(t)) return { result: "NOT_APPLICABLE", classification: null };
  if (t.startsWith("observ")) return { result: "FINDING", classification: "OBSERVATION" };
  if (t.startsWith("verbeter")) return { result: "FINDING", classification: "OBSERVATION", prefix: "Verbetermogelijkheid: " };
  if (t.startsWith("afwijking") || t === "nc") return { result: "FINDING", classification: /major/.test(norm(deviation)) ? "MAJOR" : "MINOR" };
  return { result: "NOT_ASSESSED", classification: null };
}

const findCol = (header: Cell[], re: RegExp, from = 0) => header.findIndex((c, i) => i >= from && re.test(norm(c)));
const headerRow = (rows: Rows) => rows.findIndex((r) => norm(r[0]) === "eis" && /omschrijving/.test(norm(r[1])));
const nextLetter = (n: number) => String.fromCharCode(97 + n); // 1 → b

export function parseAuditWorkbook(sheets: Record<string, Rows>, fileName = ""): ParsedAuditWorkbook {
  const warnings: string[] = [];
  const sheet = (name: string) => Object.entries(sheets).find(([k]) => norm(k) === norm(name))?.[1] ?? null;
  const general = sheet("Algemeen") ?? [];
  const part1 = sheet("Deel 1");
  const part2 = sheet("Deel 2");
  if (!part1 && !part2) throw new Error("Geen tabblad 'Deel 1' of 'Deel 2' gevonden. Is dit een interne audit CO2-prestatieladder (handboek 4.0)?");

  // Algemeen: labels in kolom A ("Datum:") met de waarde ernaast; de effectiviteit staat onder de kop "Effectiviteit van het managementsysteem".
  const value = (label: RegExp): Cell => {
    for (const r of general) {
      const i = r.findIndex((c) => label.test(norm(c)));
      if (i >= 0) return r.slice(i + 1).find((c) => text(c)) ?? null;
    }
    return null;
  };
  let effectiveness = "";
  general.forEach((r, ri) => {
    const i = r.findIndex((c) => /effectiviteit van het managementsysteem/.test(norm(c)));
    if (i >= 0) effectiveness = text(general[ri + 1]?.[i]);
  });
  const heading = text(general[0]?.[0]) || "Interne audit";
  const manual = /handboek[ _-]?(\d\.\d)/i.exec(fileName)?.[1];
  const title = `Interne audit CO2-prestatieladder – ${heading.replace(/^interne audit\s*[-–]\s*/i, "")}${manual ? ` (handboek ${manual})` : ""}`;
  const date = parseDateCell(value(/^datum:?$/));
  const line = (label: string, v: Cell) => (text(v) ? `${label}: ${text(v)}` : null);
  const scope = [
    line("Doelstelling", value(/^doelstelling/)),
    line("Locaties bezocht", value(/^locaties bezocht/)),
    line("Organisatie", value(/^organisatie:?$/)),
    line("Omvang", value(/^omvang/)),
    line("Certificaat op de website", value(/certificaat op de website/)),
    line("Website", value(/^link naar website/)),
    line("SKAO-pagina", value(/^link naar skao/)),
  ]
    .filter(Boolean)
    .join("\n");

  const requirements: AuditImportRequirement[] = [];
  const items: AuditImportItem[] = [];
  const addReq = (clause: string, full: string, parentClause: string | null) => {
    if (requirements.some((r) => r.clause === clause)) return;
    const title = shortTitle(full);
    requirements.push({
      clause,
      title,
      description: full.trim() && full.trim() !== title ? full.trim() : null,
      parentClause,
      sortOrder: requirements.length + 1,
    });
  };

  // Deel 1: ISO-structuur (4.1 … 10.2), soort bevinding + type afwijking + toelichting.
  if (part1) {
    const h = headerRow(part1);
    if (h < 0) warnings.push("Deel 1: kopregel (EIS / OMSCHRIJVING) niet gevonden; overgeslagen.");
    else {
      const head = part1[h];
      const cType = findCol(head, /type bevinding/);
      const cDev = findCol(head, /type afwijking/);
      const cNote = findCol(head, /toelichting/);
      addReq("Deel 1", "Deel 1 — Energie- en CO2-managementsysteem", null);
      let last = "";
      let extra = 0;
      for (const r of part1.slice(h + 1)) {
        const code = text(r[0]);
        const desc = text(r[1]);
        if (!desc || (code && !/^\d+(\.\d+)*$/.test(code))) continue;
        let clause: string;
        if (code) {
          clause = code;
          last = code;
          extra = 0;
        } else if (last) clause = `${last}${nextLetter(++extra)}`;
        else continue;
        addReq(clause, desc, "Deel 1");
        const { result, classification, prefix } = classify(text(r[cType]), cDev >= 0 ? text(r[cDev]) : "");
        const note = cNote >= 0 ? text(r[cNote]) : "";
        items.push({
          clause,
          result,
          notes: note || null,
          finding: classification ? { classification, description: `${prefix ?? ""}${note || `bevinding bij eis ${clause}: ${shortTitle(desc)}`}` } : null,
          action: null,
        });
      }
    }
  }

  // Deel 2: per invalshoek de eisen en daaronder de deel-eisen met bevindingen; de laatste ingevulde ronde telt.
  if (part2) {
    const h = headerRow(part2);
    if (h < 0) warnings.push("Deel 2: kopregel (EIS / OMSCHRIJVING) niet gevonden; overgeslagen.");
    else {
      const head = part2[h];
      // Rondes van rechts naar links: initieel, 1e, 2e herbeoordeling — de meest recente ingevulde ronde telt.
      const rounds: { score: number; type: number; note: number }[] = [];
      for (let i = 0; i < head.length; i++) {
        if (/^score/.test(norm(head[i]))) rounds.push({ score: i, type: findCol(head, /type bevinding/, i), note: findCol(head, /toelichting/, i) });
      }
      const order = [...rounds].sort((a, b) => roundRank(norm(head[a.score])) - roundRank(norm(head[b.score])));
      const cMeasure = findCol(head, /corrig/);
      const cOwner = findCol(head, /verantwoordelijk/);
      const cPlan = findCol(head, /planning/);
      addReq("Deel 2", "Deel 2 — Eisen trede 1 per invalshoek", null);
      let group = "Deel 2";
      let main = "";
      let lastSub = "";
      let extra = 0;
      for (const r of part2.slice(h + 1)) {
        const code = text(r[0]);
        const desc = text(r[1]);
        // Daaronder staat alleen nog de samenvatting met scores per invalshoek; die wordt niet overgenomen.
        if (/gemiddelde score/.test(norm(desc))) break;
        if (/^invalshoek [a-z]$/i.test(code)) {
          group = code.replace(/^invalshoek/i, "Invalshoek");
          addReq(group, group, "Deel 2");
          continue;
        }
        if (!desc) continue;
        const latest = order.find((o) => text(r[o.type])) ?? order[0];
        if (/^\d+\.[a-z]\.\d+$/i.test(code)) {
          main = code;
          lastSub = "";
          addReq(code, desc, group);
          continue;
        }
        if (!main) continue;
        let clause: string;
        if (/^\d+\.[a-z]\.\d+-\d+$/i.test(code)) {
          clause = code;
          lastSub = code;
          extra = 0;
        } else if (/^project/i.test(code)) clause = `${main}-P`;
        else if (!code) clause = lastSub ? `${lastSub}${nextLetter(++extra)}` : `${main}-${nextLetter(extra++)}`;
        else continue;
        addReq(clause, desc, main);
        const type = latest ? text(r[latest.type]) : "";
        const note = latest && latest.note >= 0 ? text(r[latest.note]) : "";
        const { result, classification, prefix } = classify(type, "");
        const measure = cMeasure >= 0 ? text(r[cMeasure]) : "";
        const planning = cPlan >= 0 ? text(r[cPlan]) : "";
        items.push({
          clause,
          result,
          notes: note || null,
          finding: classification ? { classification, description: `${prefix ?? ""}${note || `bevinding bij eis ${clause}: ${shortTitle(desc)}`}` } : null,
          action:
            classification && measure
              ? {
                  title: measure,
                  owner: cOwner >= 0 ? text(r[cOwner]) || null : null,
                  done: /afgerond|gereed|klaar|done|uitgevoerd/i.test(planning),
                  planning: planning || null,
                }
              : null,
        });
      }
    }
  }
  if (!date) warnings.push("Geen auditdatum gevonden op het tabblad Algemeen; vul die na het inlezen in.");

  return {
    title,
    date,
    auditor: text(value(/^auditor/)) || null,
    auditee: text(value(/^auditee/)) || null,
    scope: scope || null,
    conclusion: effectiveness ? `Effectiviteit van het managementsysteem: ${effectiveness}` : null,
    requirements,
    items,
    warnings,
  };
}

/** Volgorde van de rondes in Deel 2: de meest recente eerst (2e herbeoordeling, 1e, initieel). */
function roundRank(header: string): number {
  if (/2e|tweede/.test(header)) return 0;
  if (/1e|eerste/.test(header)) return 1;
  return 2;
}
