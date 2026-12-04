import type { ObjectiveCategory, ObjectiveStatus } from "@prisma/client";
import { normText, type ImportField } from "@/lib/spreadsheet-import";
import { addMonths } from "@/lib/compliance";

/** Code van een doelstelling: D-001 (of het eigen nummer). */
export const objectiveCode = (n: number) => `D-${String(n).padStart(3, "0")}`;
export const objectiveDisplayCode = (o: { number: number; externalRef?: string | null }) => o.externalRef || objectiveCode(o.number);

/** Statussen in de volgorde van de grafieken, met kleur (groen/geel/rood/grijs; status, geen reeks). */
export const STATUS_ORDER: ObjectiveStatus[] = ["ACHIEVED", "ON_TRACK", "PARTIAL", "AT_RISK", "OFF_TRACK", "NOT_ACHIEVED", "NOT_ASSESSED", "CANCELLED"];
export const STATUS_COLOR: Record<ObjectiveStatus, string> = {
  ACHIEVED: "#2e7d32",
  ON_TRACK: "#3fa34d",
  PARTIAL: "#f2c12e",
  AT_RISK: "#f5a524",
  OFF_TRACK: "#e04848",
  NOT_ACHIEVED: "#b00010",
  NOT_ASSESSED: "#a3a3a3",
  CANCELLED: "#d4d4d4",
};
/** Eindstatussen (periode voorbij): tellen voor 'behaald-percentage'. */
export const FINAL_STATUSES: ObjectiveStatus[] = ["ACHIEVED", "PARTIAL", "NOT_ACHIEVED"];
export const GOOD: ObjectiveStatus[] = ["ACHIEVED", "ON_TRACK"];
export const WARN: ObjectiveStatus[] = ["AT_RISK", "PARTIAL"];
export const BAD: ObjectiveStatus[] = ["OFF_TRACK", "NOT_ACHIEVED"];

/**
 * Voortgang in % van nulmeting naar streefwaarde (werkt ook bij een dalend doel, bijv. IF of CO2).
 * Geeft null als de getallen ontbreken; begrensd op 0–100 voor de balk (ruw getal in `raw`).
 */
export function objectiveProgress(
  baseline: number | null | undefined,
  target: number | null | undefined,
  current: number | null | undefined,
): { pct: number; raw: number } | null {
  if (baseline == null || target == null || current == null) return null;
  if (target === baseline) return { pct: current === target ? 100 : 0, raw: current === target ? 100 : 0 };
  const raw = ((current - baseline) / (target - baseline)) * 100;
  return { pct: Math.max(0, Math.min(100, Math.round(raw))), raw: Math.round(raw) };
}

/** Status voorstellen uit de voortgang en de verstreken tijd (de gebruiker kiest zelf; dit is een hulp). */
export function suggestStatus(progressPct: number | null, start: Date | null, deadline: Date | null, now = new Date()): ObjectiveStatus | null {
  if (progressPct == null) return null;
  if (progressPct >= 100) return "ACHIEVED";
  if (deadline && now > deadline) return progressPct >= 50 ? "PARTIAL" : "NOT_ACHIEVED";
  if (!start || !deadline || deadline <= start) return progressPct >= 50 ? "ON_TRACK" : "AT_RISK";
  const elapsed = ((now.getTime() - start.getTime()) / (deadline.getTime() - start.getTime())) * 100;
  if (progressPct >= elapsed - 10) return "ON_TRACK";
  if (progressPct >= elapsed - 30) return "AT_RISK";
  return "OFF_TRACK";
}

/** Getal in NL-notatie lezen ("3,8", "≤ 17,4", "1.234"); null als er geen getal in staat. */
export function parseNumber(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const m = String(value ?? "").match(/-?\d[\d.]*(,\d+)?|-?\d+(\.\d+)?/);
  if (!m) return null;
  let t = m[0];
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function parseObjectiveCategory(value: unknown): ObjectiveCategory | null {
  const v = normText(String(value ?? ""));
  if (!v) return null;
  if (/(co2|energie|brandstof|diesel|elektri|stroom|emissie)/.test(v)) return "CO2";
  if (/(milieu|afval|bodem|water|lozing|grondstof|circulair)/.test(v)) return "ENVIRONMENT";
  if (/(veilig|ongeval|if\b|lti|vca|wpi|lmra|toolbox|saq)/.test(v)) return "SAFETY";
  if (/(verzuim|gezond|vitaliteit|arbo)/.test(v)) return "HEALTH";
  if (/(klant|markt|tevreden|omzet|rendement)/.test(v)) return "CUSTOMER";
  if (/(wet|compliance|vergunning|certific|iso|audit)/.test(v)) return "COMPLIANCE";
  if (/(mens|personeel|opleiding|hr|functie|organisatie|samenwerk)/.test(v)) return "PEOPLE";
  if (/(strateg|missie|visie)/.test(v)) return "STRATEGIC";
  if (/(kwaliteit|proces|faalkosten|ims|afwijking)/.test(v)) return "QUALITY";
  return "OTHER";
}

export function parseObjectiveStatus(value: unknown): ObjectiveStatus | null {
  const v = normText(String(value ?? "").replace(/●/g, ""));
  if (!v) return null;
  if (/niet behaald|niet gehaald/.test(v)) return "NOT_ACHIEVED";
  if (/deels|gedeeltelijk/.test(v)) return "PARTIAL";
  if (/behaald|gehaald|gerealiseerd|gereed/.test(v)) return "ACHIEVED";
  if (/achter|vertraagd/.test(v)) return "OFF_TRACK";
  if (/aandacht|risico/.test(v)) return "AT_RISK";
  if (/op koers|op schema|loopt/.test(v)) return "ON_TRACK";
  if (/vervallen|geschrapt/.test(v)) return "CANCELLED";
  return null;
}

export const OBJECTIVE_IMPORT_FIELDS: ImportField[] = [
  { key: "externalRef", label: "Nr. (eigen register)", hints: ["nr", "nummer", "id", "nr eigen register"] },
  { key: "title", label: "Doelstelling", required: true, hints: ["doelstelling", "doel", "omschrijving", "titel"] },
  { key: "description", label: "Toelichting doelstelling (S)", hints: ["toelichting doelstelling", "toelichting doelstelling s", "specifiek", "wat precies"] },
  { key: "category", label: "Categorie", hints: ["categorie", "thema", "soort", "aspect"] },
  { key: "indicator", label: "Indicator / KPI", hints: ["indicator", "kpi", "meetmethode", "indicator en streefwaarde", "indicator kpi"] },
  { key: "baselineText", label: "Nulmeting", hints: ["nulmeting", "uitgangssituatie", "basis", "2025"] },
  { key: "targetText", label: "Streefwaarde", hints: ["streefwaarde", "doelwaarde", "norm", "target"] },
  { key: "baselineValue", label: "Nulmeting (getal)", kind: "decimal", preview: "decimal", hints: ["nulmeting getal", "nulmeting als getal"] },
  { key: "targetValue", label: "Streefwaarde (getal)", kind: "decimal", preview: "decimal", hints: ["streefwaarde getal", "streefwaarde als getal"] },
  { key: "unit", label: "Eenheid", hints: ["eenheid", "unit"] },
  { key: "owner", label: "Eigenaar", hints: ["eigenaar", "verantwoordelijk", "wie"] },
  { key: "acceptance", label: "Afgestemd met (A)", hints: ["afgestemd met", "afgestemd met a", "acceptabel", "draagvlak"] },
  {
    key: "feasibility",
    label: "Onderbouwing haalbaarheid (R)",
    hints: ["onderbouwing haalbaarheid", "onderbouwing haalbaarheid r", "haalbaarheid", "realistisch"],
  },
  { key: "startDate", label: "Startdatum", kind: "date", hints: ["startdatum", "start", "vanaf"] },
  { key: "deadline", label: "Termijn / deadline", hints: ["termijn", "deadline", "gereed", "datum", "termijn deadline"] },
  { key: "reviewInterval", label: "Beoordelen elke … maanden", kind: "int", hints: ["beoordelen elke maanden", "beoordelingsfrequentie", "frequentie"] },
  { key: "norms", label: "Normen", hints: ["normen", "geldt voor"] },
  { key: "discipline", label: "Bedrijfsonderdeel", hints: ["bu", "bedrijfsonderdeel", "discipline"] },
  { key: "status", label: "Status", hints: ["status", "resultaat", "stand van zaken"] },
  { key: "explanation", label: "Toelichting status (oorzaak en vervolg)", hints: ["oorzaak en vervolg", "toelichting status", "opmerking", "vervolg"] },
];

/**
 * Getal uit een tekst voor nulmeting/streefwaarde, zonder jaartallen en zonder wat tussen haakjes staat, en alleen als
 * het getal vooraan staat (hooguit twee woorden ervoor, zoals "IF ≤ 3,8"):
 * "IF ≤ 3,8 (−15% t.o.v. 2024)" → 3,8; "Processen in Word (2026)" → null; "DB conform PCD 1000" → null.
 */
export function numberFromText(value: string | null | undefined): number | null {
  if (!value) return null;
  const t = value.replace(/\([^)]*\)/g, " ").replace(/\b(19|20)\d{2}\b/g, " ");
  const at = t.search(/\d/);
  if (at < 0) return null;
  const before = t.slice(0, at).trim().split(/\s+/).filter(Boolean);
  if (before.length > 2) return null;
  return parseNumber(t);
}

/** Normen uit een tekst ("ISO 9001, VCA**; CO2") op code of naam; onbekende namen terug als `unknown`. */
export function matchNorms(text: string | null | undefined, norms: { id: string; code: string; name: string }[]): { ids: string[]; unknown: string[] } {
  const ids: string[] = [];
  const unknown: string[] = [];
  const norm = (s: string) => normText(s).replace(/ /g, "");
  for (const part of String(text ?? "").split(/[,;\n/]+/)) {
    const p = norm(part);
    if (!p) continue;
    const hit = norms.find((n) => norm(n.code) === p) ?? norms.find((n) => norm(n.code).startsWith(p) || p.startsWith(norm(n.code)) || norm(n.name) === p);
    if (hit) {
      if (!ids.includes(hit.id)) ids.push(hit.id);
    } else unknown.push(part.trim());
  }
  return { ids, unknown };
}

/** SMART-controle: welke letters zijn ingevuld? */
export type SmartInput = {
  title?: string | null;
  description?: string | null;
  indicator?: string | null;
  targetText?: string | null;
  targetValue?: unknown;
  ownerId?: string | null;
  ownerText?: string | null;
  acceptance?: string | null;
  feasibility?: string | null;
  deadline?: Date | null;
  termText?: string | null;
};
export const SMART_LETTERS = [
  { key: "S", label: "Specifiek", hint: "wat precies, waarom en wie is eigenaar (doelstelling, toelichting, eigenaar)" },
  { key: "M", label: "Meetbaar", hint: "indicator en streefwaarde" },
  { key: "A", label: "Acceptabel", hint: "draagvlak: met wie is het afgestemd en wie heeft het aanvaard" },
  { key: "R", label: "Realistisch", hint: "onderbouwing haalbaarheid en middelen" },
  { key: "T", label: "Tijdgebonden", hint: "deadline of termijn" },
] as const;
export type SmartKey = (typeof SMART_LETTERS)[number]["key"];

const filled = (v: unknown) => v !== null && v !== undefined && String(v).trim() !== "";

export function smartCheck(o: SmartInput): { ok: boolean; letters: Record<SmartKey, boolean>; missing: string[] } {
  const letters: Record<SmartKey, boolean> = {
    S: filled(o.title) && filled(o.description) && (filled(o.ownerId) || filled(o.ownerText)),
    M: filled(o.indicator) && (filled(o.targetText) || filled(o.targetValue)),
    A: filled(o.acceptance),
    R: filled(o.feasibility),
    T: !!o.deadline || filled(o.termText),
  };
  const missing = SMART_LETTERS.filter((l) => !letters[l.key]).map((l) => `${l.label} (${l.hint})`);
  return { ok: missing.length === 0, letters, missing };
}

/** Statussen waarbij een toelichting (oorzaak en vervolg) verplicht is. */
export const EXPLANATION_REQUIRED: ObjectiveStatus[] = ["AT_RISK", "OFF_TRACK", "NOT_ACHIEVED"];
/** Eindstatussen: geen volgende beoordeling meer. */
export const CLOSED_STATUSES: ObjectiveStatus[] = ["ACHIEVED", "NOT_ACHIEVED", "PARTIAL", "CANCELLED"];

/** Controle van een beoordeling (nieuw of gewijzigd); null = in orde. */
export function reviewProblem(r: { status: ObjectiveStatus; date: Date; explanation?: string | null }, now = new Date()): string | null {
  if (r.status === "NOT_ASSESSED") return "Kies een status.";
  if (r.date.getTime() > now.getTime() + 86_400_000) return "De datum van de beoordeling kan niet in de toekomst liggen.";
  if (EXPLANATION_REQUIRED.includes(r.status) && !r.explanation?.trim()) return "Geef bij deze status een toelichting (oorzaak en vervolg).";
  return null;
}

/**
 * Actuele stand van een doelstelling uit zijn beoordelingen (na toevoegen, wijzigen of verwijderen): de meest recente
 * beoordeling bepaalt status, laatst beoordeeld en de volgende beoordeling; de gemeten waarde is die van de meest recente
 * beoordeling met een waarde. Zonder beoordelingen: nog niet beoordeeld, volgende = start (of aanmaakdatum) + frequentie.
 */
export function objectiveStateFromReviews<V>(
  reviews: { date: Date; createdAt: Date; status: ObjectiveStatus; currentValue: V | null }[],
  o: { reviewIntervalMonths: number; startDate: Date | null; createdAt: Date },
): { status: ObjectiveStatus; lastReviewDate: Date | null; nextReviewDate: Date | null; currentValue: V | null } {
  const sorted = [...reviews].sort((a, b) => b.date.getTime() - a.date.getTime() || b.createdAt.getTime() - a.createdAt.getTime());
  const latest = sorted[0];
  if (!latest)
    return { status: "NOT_ASSESSED", lastReviewDate: null, nextReviewDate: addMonths(o.startDate ?? o.createdAt, o.reviewIntervalMonths), currentValue: null };
  const withValue = sorted.find((r) => r.currentValue !== null && r.currentValue !== undefined);
  return {
    status: latest.status,
    lastReviewDate: latest.date,
    nextReviewDate: CLOSED_STATUSES.includes(latest.status) ? null : addMonths(latest.date, o.reviewIntervalMonths),
    currentValue: withValue?.currentValue ?? null,
  };
}
