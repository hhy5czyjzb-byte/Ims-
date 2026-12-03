import { samePerson } from "./auditor-checks";

/**
 * "Mijn werk": alles wat bij één persoon ligt, uit alle modules (puur deel; het laden staat in `my-work-data.ts`).
 * Dezelfde lijst wordt gebruikt voor de pagina `/mijn-werk` en voor de wekelijkse herinneringsmail.
 */

export type WorkKind = "action" | "legal" | "risk" | "objective" | "report" | "supplier" | "locationAudit" | "audit";

export type WorkItem = {
  kind: WorkKind;
  id: string;
  code: string;
  title: string;
  href: string;
  /** Uiterste datum (deadline, volgende toetsing/beoordeling, geplande datum); null = geen datum. */
  due: Date | null;
  /** Wat er moet gebeuren, bijv. "Toetsen", "Beoordelen", "Auditor". */
  todo: string;
  /** Korte extra informatie (status, soort). */
  detail?: string;
  /** Aandachtspunt dat geen datum is, bijv. "Nog nooit getoetst", "Oorzaak ontbreekt". */
  flag?: string;
};

export type DueBand = "overdue" | "week" | "month" | "later" | "none";

export const DUE_BAND_LABEL: Record<DueBand, string> = {
  overdue: "Te laat",
  week: "Deze week",
  month: "Binnen een maand",
  later: "Later",
  none: "Geen datum",
};

/** Lijsten binnen deze termijn (dagen) komen op Mijn werk; wat verder weg ligt staat alleen in het register. */
export const HORIZON_DAYS = 90;
/** In de herinneringsmail: te laat en alles wat binnen zoveel dagen verloopt. */
export const MAIL_DAYS = 14;

const DAY = 86_400_000;

/** Begin van de dag (lokale tijd van de server; de app draait in Europe/Amsterdam of UTC, het verschil valt binnen een dag). */
export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** In welke termijn valt een datum? Te laat = vóór vandaag; deze week = vandaag t/m over 7 dagen. */
export function dueBand(due: Date | null | undefined, today: Date): DueBand {
  if (!due) return "none";
  const t0 = startOfDay(today).getTime();
  const t = due.getTime();
  if (t < t0) return "overdue";
  if (t < t0 + 8 * DAY) return "week";
  if (t < t0 + 31 * DAY) return "month";
  return "later";
}

/** Aantal dagen te laat (positief) of nog te gaan (negatief), afgerond op hele dagen. */
export function daysLate(due: Date, today: Date): number {
  return Math.round((startOfDay(today).getTime() - startOfDay(due).getTime()) / DAY);
}

/** Korte tekst bij een datum: "3 dagen te laat", "vandaag", "over 5 dagen". */
export function dueText(due: Date | null, today: Date): string {
  if (!due) return "";
  const d = daysLate(due, today);
  if (d === 0) return "vandaag";
  if (d === 1) return "1 dag te laat";
  if (d > 1) return `${d} dagen te laat`;
  if (d === -1) return "morgen";
  return `over ${-d} dagen`;
}

/** Op datum (vroegste eerst), zonder datum achteraan; bij gelijke datum op code. */
export function sortWork(items: WorkItem[]): WorkItem[] {
  return [...items].sort((a, b) => {
    const da = a.due?.getTime() ?? Infinity;
    const db = b.due?.getTime() ?? Infinity;
    if (da !== db) return da - db;
    return a.code.localeCompare(b.code, "nl", { numeric: true });
  });
}

export type WorkSummary = Record<DueBand, number> & { total: number; flagged: number };

export function workSummary(items: WorkItem[], today: Date): WorkSummary {
  const s: WorkSummary = { overdue: 0, week: 0, month: 0, later: 0, none: 0, total: items.length, flagged: 0 };
  for (const i of items) {
    s[dueBand(i.due, today)]++;
    if (i.flag) s.flagged++;
  }
  return s;
}

/** Wat in de herinneringsmail komt: te laat, binnen `MAIL_DAYS` dagen, of met een aandachtspunt (zonder datum). */
export function mailItems(items: WorkItem[], today: Date, days = MAIL_DAYS): WorkItem[] {
  const limit = startOfDay(today).getTime() + (days + 1) * DAY;
  return sortWork(items.filter((i) => (i.due ? i.due.getTime() < limit : !!i.flag)));
}

/** De onderdelen van Mijn werk, in deze volgorde. */
export const WORK_GROUPS: { kind: WorkKind; title: string; empty: string; more?: { label: string; href: string } }[] = [
  { kind: "action", title: "Acties", empty: "Je hebt geen open acties.", more: { label: "Al mijn acties", href: "/acties?eigenaar=mij" } },
  {
    kind: "legal",
    title: "Wet- en regelgeving toetsen",
    empty: `Geen toetsingen in de komende ${HORIZON_DAYS} dagen.`,
    more: { label: "Al mijn wettelijke eisen", href: "/wetgeving?eigenaar=mij" },
  },
  { kind: "audit", title: "Audits", empty: "Je bent bij geen geplande audit betrokken." },
  { kind: "locationAudit", title: "Compliance-audits per vestiging", empty: "Geen compliance-audits voor jou." },
  { kind: "supplier", title: "Leveranciers beoordelen", empty: "Geen beoordelingen die op jou wachten." },
  { kind: "objective", title: "Doelstellingen beoordelen", empty: "Je bent geen eigenaar van een lopende doelstelling." },
  { kind: "risk", title: "Risico's en kansen herbeoordelen", empty: `Geen herbeoordelingen in de komende ${HORIZON_DAYS} dagen.` },
  { kind: "report", title: "Meldingen in behandeling", empty: "Je behandelt geen open meldingen." },
];

export const WORK_KIND_LABEL: Record<WorkKind, string> = Object.fromEntries(WORK_GROUPS.map((g) => [g.kind, g.title])) as Record<WorkKind, string>;

/**
 * Staat deze persoon in een tekstveld met namen (auditor of auditee bij een audit)? Meerdere namen gescheiden door
 * komma, puntkomma, "/", "&", "+" of " en "; functies tussen haakjes tellen niet mee ("Jan Jansen (QHSE)").
 */
export function namedIn(text: string | null | undefined, name: string | null | undefined): boolean {
  if (!text || !name) return false;
  return text
    .replace(/\([^)]*\)/g, " ")
    .split(/[,;/&+\n]| en /i)
    .map((s) => s.trim())
    .some((s) => s && samePerson(s, name));
}
