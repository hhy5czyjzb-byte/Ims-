import type { SupplierCertificateKind, SupplierCriterionCategory, SupplierScoreType, SupplierStatus } from "@prisma/client";

/**
 * Leveranciersbeoordeling (ISO 9001 §8.4, ISO 14001, VCA): pure rekenregels, zonder database.
 *
 * - Scores: G/M/S (goed/matig/slecht) of JA/NEE. Voor het eindoordeel telt JA als G en NEE als M.
 * - VCA-criteria vervallen als de leverancier op de beoordelingsdatum een geldig VCA-certificaat heeft.
 * - Eindoordeel (drempels instelbaar): ≥ rejectS × S = afgekeurd; ≥ conditionalS × S of ≥ conditionalM × M = voorwaardelijk;
 *   anders goedgekeurd.
 */

export type ScoreValue = "G" | "M" | "S" | "JA" | "NEE";
export type Verdict = Exclude<SupplierStatus, "NEW">;

export const GMS_VALUES = ["G", "M", "S"] as const;
export const YES_NO_VALUES = ["JA", "NEE"] as const;
export const SCORE_LABEL: Record<ScoreValue, string> = { G: "Goed", M: "Matig", S: "Slecht", JA: "Ja", NEE: "Nee" };

export const CATEGORY_ORDER: SupplierCriterionCategory[] = ["QUALITY", "ENVIRONMENT", "VCA"];

export type ScoreRow = {
  category: SupplierCriterionCategory;
  scoreType: SupplierScoreType;
  onlyWithoutVca: boolean;
  deriveFrom?: SupplierCertificateKind | null;
  value: string | null;
  note?: string | null;
  description?: string;
};

export type Thresholds = { rejectS: number; conditionalS: number; conditionalM: number };
export const DEFAULT_THRESHOLDS: Thresholds = { rejectS: 2, conditionalS: 1, conditionalM: 3 };
export const THRESHOLDS_KEY = "suppliers.thresholds";

/** Drempels uit de instelling (JSON); ongeldige of ontbrekende waarden → standaard. */
export function parseThresholds(raw: string | null | undefined): Thresholds {
  try {
    const v = JSON.parse(raw ?? "{}") as Partial<Thresholds>;
    const n = (x: unknown, d: number) => (Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 50 ? (x as number) : d);
    return { rejectS: n(v.rejectS, 2), conditionalS: n(v.conditionalS, 1), conditionalM: n(v.conditionalM, 3) };
  } catch {
    return { ...DEFAULT_THRESHOLDS };
  }
}

export const isValidValue = (scoreType: SupplierScoreType, v: string | null | undefined): v is ScoreValue =>
  !!v && (scoreType === "GMS" ? (GMS_VALUES as readonly string[]).includes(v) : (YES_NO_VALUES as readonly string[]).includes(v));

/** Telt als G, M of S voor het eindoordeel (JA = G, NEE = M). */
export function weight(v: string | null | undefined): "G" | "M" | "S" | null {
  if (v === "G" || v === "JA") return "G";
  if (v === "M" || v === "NEE") return "M";
  if (v === "S") return "S";
  return null;
}

type Cert = { kind: SupplierCertificateKind; validUntil: Date | null };

/** Geldig certificaat van deze soort op de datum (zonder einddatum telt als geldig). */
export function hasValidCertificate(certs: readonly Cert[], kind: SupplierCertificateKind, on: Date): boolean {
  const day = Date.UTC(on.getUTCFullYear(), on.getUTCMonth(), on.getUTCDate());
  return certs.some((c) => c.kind === kind && (!c.validUntil || c.validUntil.getTime() >= day));
}

/** Criteria die meetellen: zonder de VCA-criteria als de leverancier VCA-gecertificeerd is. */
export function visibleScores<T extends Pick<ScoreRow, "onlyWithoutVca">>(scores: readonly T[], vcaCertified: boolean): T[] {
  return scores.filter((s) => !(vcaCertified && s.onlyWithoutVca));
}

export function countWeights(scores: readonly Pick<ScoreRow, "value">[]) {
  const c = { G: 0, M: 0, S: 0, open: 0 };
  for (const s of scores) {
    const w = weight(s.value);
    if (w) c[w]++;
    else c.open++;
  }
  return c;
}

/** Voorgesteld eindoordeel uit de (zichtbare) scores; null zolang er niets is ingevuld. */
export function proposeVerdict(scores: readonly Pick<ScoreRow, "value">[], t: Thresholds = DEFAULT_THRESHOLDS): Verdict | null {
  const c = countWeights(scores);
  if (c.G + c.M + c.S === 0) return null;
  if (c.S >= t.rejectS) return "REJECTED";
  if (c.S >= t.conditionalS || c.M >= t.conditionalM) return "CONDITIONAL";
  return "APPROVED";
}

export type Light = "green" | "orange" | "red" | "open" | "na";

/** Stoplicht per categorie: rood bij een S, oranje bij een M (of NEE), groen als alles G is; "open" als nog niet alles is ingevuld, "na" als de categorie vervalt. */
export function categoryLight(scores: readonly Pick<ScoreRow, "value">[]): Light {
  if (!scores.length) return "na";
  const c = countWeights(scores);
  if (c.S) return "red";
  if (c.open) return "open";
  if (c.M) return "orange";
  return "green";
}

/** Voorstel voor een afgeleid criterium (bijv. ISO 14001): JA bij een geldig certificaat, anders NEE. */
export function derivedValue(deriveFrom: SupplierCertificateKind | null | undefined, certs: readonly Cert[], on: Date): ScoreValue | null {
  if (!deriveFrom) return null;
  return hasValidCertificate(certs, deriveFrom, on) ? "JA" : "NEE";
}

/** Wat ontbreekt er nog om in te dienen (zichtbare scores): niet ingevuld, toelichting bij M/S, afwijken van het certificaat zonder toelichting. */
export function scoreProblems(scores: readonly ScoreRow[], opts: { certs?: readonly Cert[]; on?: Date } = {}): string[] {
  const out: string[] = [];
  const open = scores.filter((s) => !isValidValue(s.scoreType, s.value));
  if (open.length) out.push(`${open.length} criteri${open.length === 1 ? "um is" : "a zijn"} nog niet beoordeeld.`);
  const noNote = scores.filter((s) => (s.value === "M" || s.value === "S") && !s.note?.trim());
  if (noNote.length) out.push(`Toelichting ontbreekt bij ${noNote.length} score${noNote.length === 1 ? "" : "s"} M of S${listNames(noNote)}.`);
  if (opts.certs && opts.on) {
    const deviate = scores.filter((s) => s.deriveFrom && s.value && s.value !== derivedValue(s.deriveFrom, opts.certs!, opts.on!) && !s.note?.trim());
    if (deviate.length) out.push(`Toelichting ontbreekt waar de score afwijkt van het certificaat${listNames(deviate)}.`);
  }
  return out;
}

const listNames = (rows: readonly ScoreRow[]) => {
  const names = rows.map((r) => r.description).filter(Boolean) as string[];
  return names.length ? ` (${names.slice(0, 3).join(", ")}${names.length > 3 ? ", …" : ""})` : "";
};

/** Wat ontbreekt er om vrij te geven. */
export function releaseProblems(p: { verdict: Verdict | null; proposed: Verdict | null; reason?: string | null; openActions: number }): string[] {
  const out: string[] = [];
  if (!p.verdict) out.push("Kies een eindoordeel.");
  if (p.verdict && p.proposed && p.verdict !== p.proposed && !p.reason?.trim()) out.push("Geef een reden waarom het eindoordeel afwijkt van het voorstel.");
  if ((p.verdict === "CONDITIONAL" || p.verdict === "REJECTED") && p.openActions < 1)
    out.push("Bij voorwaardelijk of afgekeurd is minimaal één verbeteractie nodig.");
  return out;
}

/** Volgende versie van een ronde in dat jaar: 2025.01, 2025.02, … */
export function nextRoundVersion(year: number, existing: readonly string[]): string {
  const nums = existing.filter((v) => v.startsWith(`${year}.`)).map((v) => Number(v.slice(5)) || 0);
  return `${year}.${String(Math.max(0, ...nums) + 1).padStart(2, "0")}`;
}

export type CertState = "valid" | "expiring" | "expired" | "none";
export const CERT_WARN_DAYS = 60;

/** Geldigheid van een certificaat: verlopen, verloopt binnen 60 dagen, geldig (zonder datum: geldig). */
export function certificateState(validUntil: Date | null | undefined, today: Date = new Date(), warnDays = CERT_WARN_DAYS): CertState {
  if (!validUntil) return "valid";
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (validUntil.getTime() < day) return "expired";
  if (validUntil.getTime() <= day + warnDays * 86_400_000) return "expiring";
  return "valid";
}

/** Achterstallig: niet vrijgegeven na de einddatum van de (open) ronde. */
export const isOverdue = (e: { status: string; round: { dueDate: Date; status: string } }, today: Date = new Date()) =>
  e.status !== "RELEASED" && e.round.status === "OPEN" && e.round.dueDate.getTime() < today.getTime();

/** Standaardcriteria (zoals de huidige Excel); de seed zet ze één keer in de database. */
export const DEFAULT_CRITERIA: {
  category: SupplierCriterionCategory;
  description: string;
  scoreType: SupplierScoreType;
  onlyWithoutVca?: boolean;
  deriveFrom?: SupplierCertificateKind;
  helpSource?: "complaints" | "incidents";
}[] = [
  { category: "QUALITY", description: "Kwaliteit geleverde producten/diensten", scoreType: "GMS" },
  { category: "QUALITY", description: "Prijs-kwaliteitverhouding", scoreType: "GMS" },
  { category: "QUALITY", description: "Leverbetrouwbaarheid", scoreType: "GMS" },
  { category: "QUALITY", description: "Flexibiliteit bij speciale wensen", scoreType: "GMS" },
  { category: "QUALITY", description: "Juistheid documenten", scoreType: "GMS" },
  { category: "QUALITY", description: "Communicatie en bereikbaarheid", scoreType: "GMS" },
  { category: "QUALITY", description: "Aantal klachten", scoreType: "GMS", helpSource: "complaints" },
  { category: "QUALITY", description: "Oplossen van klachten", scoreType: "GMS", helpSource: "complaints" },
  { category: "ENVIRONMENT", description: "Komt actief met (milieu)verbetervoorstellen", scoreType: "GMS" },
  { category: "ENVIRONMENT", description: "Heeft ISO 14001 of gelijkwaardig", scoreType: "YES_NO", deriveFrom: "ISO14001" },
  { category: "ENVIRONMENT", description: "Voert afval correct af", scoreType: "GMS" },
  { category: "ENVIRONMENT", description: "Gebruikt duurzame materialen", scoreType: "GMS" },
  { category: "ENVIRONMENT", description: "Gaat bewust om met energie", scoreType: "GMS" },
  { category: "VCA", description: "RI&E, TRA en LMRA in orde", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "Opleidingen en taalbeheersing in orde", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "Toolboxen en bewustzijn", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "Werkplekinspecties", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "PMO", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "Gereedschappen en PBM", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "Beoordeling sub-onderaannemers", scoreType: "GMS", onlyWithoutVca: true },
  { category: "VCA", description: "Incidenten", scoreType: "GMS", onlyWithoutVca: true, helpSource: "incidents" },
];

/** Namen uit een geplakte lijst (één per regel; ook puntkomma/tab), zonder lege en dubbele regels. */
export function parseNameList(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of text.split(/\r?\n|;|\t/)) {
    const name = line.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}
