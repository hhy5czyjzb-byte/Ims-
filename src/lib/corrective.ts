import type { ActionKind, FindingClass } from "@prisma/client";

/**
 * Correctie vs. corrigerende maatregel (ISO 9001/14001 §10.2):
 * - correctie = het directe probleem oplossen (symptoom);
 * - corrigerende maatregel = de oorzaak wegnemen zodat het niet terugkomt → oorzaakanalyse (root cause) verplicht.
 * Voor taken en verbeteringen is een oorzaak niet nodig. De oorzaak mag later worden ingevuld (bij het aanmaken is die vaak
 * nog niet bekend); hij is verplicht om een corrigerende maatregel op Gereed te zetten.
 */
export const requiresRootCause = (kind: ActionKind) => kind === "CORRECTIVE";

/** Controle bij opslaan van een actie: een corrigerende maatregel op Gereed zetten kan pas met een oorzaak. Foutmelding of null. */
export function rootCauseProblem(kind: ActionKind, rootCause: string | null | undefined, status: string = "DONE"): string | null {
  if (status === "DONE" && requiresRootCause(kind) && !rootCause?.trim())
    return "Vul eerst de oorzaak (root cause) in voordat je deze corrigerende maatregel op Gereed zet: welke oorzaak neemt de maatregel weg?";
  return null;
}

type FindingForClose = {
  classification: FindingClass;
  rootCause: string | null;
  actions: { status: string; kind: ActionKind; rootCause?: string | null }[];
};

/**
 * De oorzaak(analyse) van een bevinding: wordt vastgelegd bij de corrigerende maatregel(en) — niet nog eens bij de
 * bevinding. Een oorzaak die vroeger bij de bevinding zelf is ingevuld telt ook mee.
 */
export function findingRootCauses(f: FindingForClose): string[] {
  const causes = [f.rootCause, ...f.actions.filter((a) => a.kind === "CORRECTIVE" && a.status !== "CANCELLED").map((a) => a.rootCause)]
    .map((c) => c?.trim())
    .filter((c): c is string => !!c);
  return [...new Set(causes)];
}

/**
 * Redenen waarom een auditbevinding nog niet kan worden afgehandeld (leeg = mag).
 * Major/minor: minstens één corrigerende maatregel met een oorzaak (de oorzaakanalyse staat bij de actie); alle acties
 * gereed of vervallen.
 */
export function findingCloseProblems(f: FindingForClose): string[] {
  const problems: string[] = [];
  const open = f.actions.filter((a) => a.status === "OPEN" || a.status === "IN_PROGRESS").length;
  if (open) problems.push(`Er staan nog ${open} actie(s) open; rond die eerst af (of zet ze op 'Vervallen').`);
  if (f.classification !== "OBSERVATION") {
    if (!f.actions.some((a) => a.kind === "CORRECTIVE" && a.status !== "CANCELLED"))
      problems.push(
        "Voeg een corrigerende maatregel toe die de oorzaak wegneemt, met de oorzaak erbij (een correctie alleen is niet genoeg bij een major of minor).",
      );
    else if (!findingRootCauses(f).length)
      problems.push("Vul bij de corrigerende maatregel de oorzaak in (de oorzaakanalyse); die is verplicht bij een major of minor.");
  }
  return problems;
}
