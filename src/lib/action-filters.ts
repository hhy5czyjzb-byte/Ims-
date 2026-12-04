import type { ActionKind, ActionPriority, ActionSource, ActionStatus, Prisma } from "@prisma/client";
import { disciplineIdWhere } from "./own-department";
import { ACTION_KIND_LABEL, ACTION_PRIORITY_LABEL, ACTION_SOURCE_LABEL, ACTION_STATUS_LABEL } from "@/lib/labels";
import { anyOf, enumValues, filterValues } from "@/lib/filter-values";

export type ActionSearch = {
  q?: string;
  status?: string; // lopend (standaard) / verlopen / week / alle / OPEN / …
  bron?: string;
  soort?: string;
  prio?: string;
  eigenaar?: string; // mij / user-id / "geen"
  discipline?: string;
  locatie?: string;
  oorzaak?: string; // "geen" = zonder oorzaak (root cause)
  tab?: string;
  klasse?: string; // tab auditbevindingen: classificatie
  norm?: string; // tab auditbevindingen: norm
  eis?: string; // tab auditbevindingen: normeis
};

const startOfToday = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

/** Filters van de actielijst (gedeeld door overzicht en export); voorwaarden in AND. */
export function actionWhere(sp: ActionSearch, userId: string, now = new Date()): Prisma.ActionWhereInput {
  const and: Prisma.ActionWhereInput[] = [];
  const today = startOfToday(now);
  const runningIn = { in: ["OPEN", "IN_PROGRESS"] as ActionStatus[] };
  // Meerdere keuzes per filter ("|") = een van de keuzes.
  const status = anyOf<Prisma.ActionWhereInput>(
    filterValues(sp.status ?? "lopend").map((s) =>
      s === "lopend"
        ? { status: runningIn }
        : s === "verlopen"
          ? { status: runningIn, deadline: { lt: today } }
          : s === "week"
            ? { status: runningIn, deadline: { gte: today, lt: new Date(today.getTime() + 7 * 86_400_000) } }
            : s in ACTION_STATUS_LABEL
              ? { status: s as ActionStatus }
              : null,
    ),
  );
  if (status) and.push(status);
  if (sp.q) {
    const q = { contains: sp.q, mode: "insensitive" as const };
    const n = Number(sp.q.replace(/^#/, ""));
    and.push({
      OR: [
        { title: q },
        { description: q },
        { ownerText: q },
        { externalRef: { equals: sp.q.trim(), mode: "insensitive" } },
        ...(Number.isInteger(n) && n > 0 ? [{ number: n }] : []),
      ],
    });
  }
  const sources = enumValues<ActionSource>(sp.bron, ACTION_SOURCE_LABEL);
  if (sources.length) and.push({ source: { in: sources } });
  const kinds = enumValues<ActionKind>(sp.soort, ACTION_KIND_LABEL);
  if (kinds.length) and.push({ kind: { in: kinds } });
  const prios = enumValues<ActionPriority>(sp.prio, ACTION_PRIORITY_LABEL);
  if (prios.length) and.push({ priority: { in: prios } });
  const owners = filterValues(sp.eigenaar);
  const ownerIds = owners.filter((o) => o !== "geen").map((o) => (o === "mij" ? userId : o));
  const owner = anyOf<Prisma.ActionWhereInput>([
    ownerIds.length ? { ownerId: { in: ownerIds } } : null,
    owners.includes("geen") ? { ownerId: null, ownerText: null } : null,
  ]);
  if (owner) and.push(owner);
  const discipline = disciplineIdWhere(sp.discipline);
  if (discipline) and.push(discipline as Prisma.ActionWhereInput);
  const locations = filterValues(sp.locatie);
  if (locations.length) and.push({ locationId: { in: locations } });
  if (sp.oorzaak === "geen") and.push({ OR: [{ rootCause: null }, { rootCause: "" }] });
  return and.length ? { AND: and } : {};
}

/** Herkomst als code + link (melding, auditbevinding, risico, …), voor in de lijst. */
export const actionOriginInclude = {
  report: { select: { id: true, number: true, externalRef: true, type: true } },
  finding: { select: { id: true, number: true, auditId: true, audit: { select: { number: true } } } },
  risk: { select: { id: true, number: true, externalRef: true, type: true } },
  legalRequirement: { select: { id: true, number: true, externalRef: true } },
  environmentalAspect: { select: { id: true, number: true, externalRef: true } },
  reductionTarget: { select: { id: true, title: true } },
  managementReview: { select: { id: true, year: true } },
  objective: { select: { id: true, number: true, externalRef: true } },
  locationAuditAnswer: { select: { auditId: true, audit: { select: { number: true } } } },
  supplierEvaluation: { select: { id: true, round: { select: { version: true } }, supplier: { select: { name: true } } } },
} as const;
