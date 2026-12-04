import { prisma } from "./db";
import { legalDisplayCode } from "./compliance";
import { riskDisplayCode } from "./risk";
import { objectiveDisplayCode, FINAL_STATUSES } from "./objectives";
import { reportDisplayCode } from "./reports";
import { locationAuditCode } from "./location-audit";
import { auditCode } from "./audit-plan";
import { ownCode } from "./audit-program";
import { richToPlain } from "./rich-text";
import { ACTION_KIND_LABEL, ACTION_STATUS_LABEL, AUDIT_STATUS_LABEL, COMPLIANCE_STATUS_LABEL, OBJECTIVE_STATUS_LABEL, REPORT_TYPE_LABEL } from "./labels";
import { hiddenModulesFor } from "./rbac";
import { pathVisible } from "./rbac-config";
import { applyRbacSettings } from "./rbac-data";
import type { Role } from "@prisma/client";
import { HORIZON_DAYS, namedIn, sortWork, startOfDay, type WorkItem } from "./my-work";

const DAY = 86_400_000;

/**
 * Alles wat bij deze persoon ligt (zie `my-work.ts`). Alleen lezen; geen rechtencontrole (die doet de aanroeper).
 * Met `role`: zonder de onderdelen die voor die rol uitstaan (Stamgegevens → Rollen en rechten).
 */
export async function loadMyWork(
  person: { id: string; name: string | null; role?: Role; customRoleId?: string | null },
  today = new Date(),
): Promise<WorkItem[]> {
  const horizon = new Date(startOfDay(today).getTime() + (HORIZON_DAYS + 1) * DAY);
  const id = person.id;

  const [actions, legal, risks, objectives, reports, evaluations, locationAudits, audits] = await Promise.all([
    prisma.action.findMany({
      where: { ownerId: id, status: { in: ["OPEN", "IN_PROGRESS"] } },
      select: { id: true, number: true, title: true, status: true, kind: true, rootCause: true, deadline: true },
    }),
    prisma.legalRequirement.findMany({
      where: {
        ownerId: id,
        active: true,
        applicability: { not: "NO" },
        status: { not: "NOT_APPLICABLE" },
        OR: [{ nextReviewDate: { lt: horizon } }, { nextReviewDate: null, status: "NOT_ASSESSED" }],
      },
      select: { id: true, number: true, externalRef: true, title: true, article: true, status: true, nextReviewDate: true },
    }),
    prisma.risk.findMany({
      where: { ownerId: id, status: { not: "CLOSED" }, reviewDate: { lt: horizon } },
      select: { id: true, number: true, type: true, externalRef: true, title: true, reviewDate: true },
    }),
    prisma.objective.findMany({
      where: { ownerId: id, active: true, status: { notIn: [...FINAL_STATUSES, "CANCELLED"] } },
      select: { id: true, number: true, externalRef: true, title: true, status: true, nextReviewDate: true },
    }),
    prisma.report.findMany({
      where: { ownerId: id, status: { in: ["NEW", "IN_PROGRESS"] } },
      select: { id: true, number: true, externalRef: true, title: true, type: true, occurredAt: true },
    }),
    prisma.supplierEvaluation.findMany({
      where: { evaluatorId: id, status: "DRAFT", round: { status: "OPEN" } },
      select: { id: true, supplier: { select: { name: true } }, round: { select: { version: true, dueDate: true } } },
    }),
    prisma.locationAudit.findMany({
      where: { auditorId: id, status: { in: ["PLANNED", "IN_PROGRESS"] } },
      select: { id: true, number: true, date: true, status: true, location: { select: { name: true } } },
    }),
    // Auditor en auditee staan als tekst bij een audit: op naam vergelijken.
    person.name
      ? prisma.audit.findMany({
          where: { status: { in: ["PLANNED", "IN_PROGRESS"] }, OR: [{ auditor: { not: null } }, { auditee: { not: null } }] },
          select: { id: true, number: true, title: true, status: true, plannedDate: true, auditor: true, auditee: true },
        })
      : Promise.resolve([]),
  ]);

  const items: WorkItem[] = [];

  for (const a of actions)
    items.push({
      kind: "action",
      id: a.id,
      code: `#${a.number}`,
      title: a.title,
      href: `/acties/${a.id}`,
      due: a.deadline,
      todo: "Uitvoeren",
      detail: `${ACTION_KIND_LABEL[a.kind]} · ${ACTION_STATUS_LABEL[a.status]}`,
      flag: a.kind === "CORRECTIVE" && !a.rootCause?.trim() ? "Oorzaak nog invullen" : a.deadline ? undefined : "Geen deadline",
    });

  for (const l of legal)
    items.push({
      kind: "legal",
      id: l.id,
      code: legalDisplayCode(l),
      title: l.article ? `${l.title} – ${l.article}` : l.title,
      href: `/wetgeving/${l.id}#toetsing`,
      due: l.nextReviewDate,
      todo: "Toetsen",
      detail: COMPLIANCE_STATUS_LABEL[l.status],
      flag: !l.nextReviewDate ? "Nog nooit getoetst" : undefined,
    });

  for (const r of risks)
    items.push({
      kind: "risk",
      id: r.id,
      code: riskDisplayCode(r),
      title: r.title,
      href: `/risicos/${r.id}`,
      due: r.reviewDate,
      todo: "Herbeoordelen",
      detail: r.type === "OPPORTUNITY" ? "Kans" : "Risico",
    });

  for (const o of objectives)
    items.push({
      kind: "objective",
      id: o.id,
      code: objectiveDisplayCode(o),
      title: o.title,
      href: `/doelstellingen/${o.id}`,
      due: o.nextReviewDate,
      todo: "Voortgang beoordelen",
      detail: OBJECTIVE_STATUS_LABEL[o.status],
      flag: !o.nextReviewDate ? "Nog niet beoordeeld" : undefined,
    });

  for (const r of reports)
    items.push({
      kind: "report",
      id: r.id,
      code: reportDisplayCode(r),
      title: r.title,
      href: `/meldingen/${r.id}`,
      due: null,
      todo: "Behandelen",
      detail: REPORT_TYPE_LABEL[r.type],
      flag: "Open melding",
    });

  for (const e of evaluations)
    items.push({
      kind: "supplier",
      id: e.id,
      code: e.round.version,
      title: e.supplier.name,
      href: `/leveranciers/beoordeling/${e.id}`,
      due: e.round.dueDate,
      todo: "Beoordelen en indienen",
      detail: "Concept",
    });

  for (const la of locationAudits)
    items.push({
      kind: "locationAudit",
      id: la.id,
      code: locationAuditCode(la.number),
      title: la.location.name,
      href: `/wetgeving/vestigingen/${la.id}`,
      due: la.date,
      todo: la.status === "IN_PROGRESS" ? "Afronden" : "Uitvoeren",
      detail: AUDIT_STATUS_LABEL[la.status],
    });

  for (const au of audits) {
    const auditor = namedIn(au.auditor, person.name);
    const auditee = namedIn(au.auditee, person.name);
    if (!auditor && !auditee) continue;
    items.push({
      kind: "audit",
      id: au.id,
      code: ownCode(au.title) ?? auditCode(au.number),
      title: richToPlain(au.title),
      href: `/audits/${au.id}`,
      due: au.plannedDate,
      todo: auditor ? "Auditor" : "Wordt geaudit",
      detail: AUDIT_STATUS_LABEL[au.status],
    });
  }

  if (person.role) {
    await applyRbacSettings();
    const hidden = hiddenModulesFor({ role: person.role, customRoleId: person.customRoleId });
    if (hidden.length) return sortWork(items.filter((i) => pathVisible(hidden, i.href)));
  }
  return sortWork(items);
}
