import type { Prisma } from "@prisma/client";
import { prisma } from "./db";
import { hiddenModulesFor, type RbacUser } from "./rbac";
import { pathVisible } from "./rbac-config";
import { MAX_PER_KIND, parseCode, searchTerms, snippet, termsWhere, type CodeQuery, type SearchKind } from "./search";
import { riskDisplayCode } from "./risk";
import { legalDisplayCode } from "./compliance";
import { reportDisplayCode } from "./reports";
import { auditCode, findingCode } from "./audit-plan";
import { aspectDisplayCode } from "./aspects";
import { objectiveDisplayCode } from "./objectives";
import {
  ACTION_STATUS_LABEL,
  AUDIT_STATUS_LABEL,
  COMPLIANCE_STATUS_LABEL,
  FINDING_CLASS_LABEL,
  FINDING_STATUS_LABEL,
  OBJECTIVE_STATUS_LABEL,
  REPORT_STATUS_LABEL,
  REPORT_TYPE_LABEL,
  RISK_STATUS_LABEL,
  RISK_TYPE_LABEL,
  SUPPLIER_STATUS_LABEL,
  SUPPLIER_TYPE_LABEL,
} from "./labels";

export type SearchHit = { id: string; code?: string; title: string; meta: string; snippet: string; href: string; external?: boolean };
export type SearchGroup = { kind: SearchKind; label: string; listHref: string; hits: SearchHit[]; more: boolean };

type Def = {
  kind: SearchKind;
  label: string;
  /** Pad van het onderdeel (verborgen onderdelen worden niet doorzocht) en de lijst. */
  path: string;
  run: (where: (fields: string[], code?: (c: CodeQuery) => object | null) => object, terms: string[], take: number) => Promise<SearchHit[]>;
};

const DEFS: Def[] = [
  {
    kind: "action",
    label: "Acties",
    path: "/acties",
    run: async (where, terms, take) =>
      (
        await prisma.action.findMany({
          where: where(["title", "description", "externalRef", "ownerText", "rootCause", "result"], (c) =>
            c.kind === "action" ? { number: c.number } : null,
          ) as Prisma.ActionWhereInput,
          select: {
            id: true,
            number: true,
            externalRef: true,
            title: true,
            description: true,
            status: true,
            owner: { select: { name: true } },
            ownerText: true,
          },
          orderBy: { number: "desc" },
          take,
        })
      ).map((a) => ({
        id: a.id,
        code: `#${a.number}`,
        title: a.title,
        meta: [ACTION_STATUS_LABEL[a.status], a.owner?.name ?? a.ownerText].filter(Boolean).join(" · "),
        snippet: snippet(a.description, terms),
        href: `/acties/${a.id}`,
      })),
  },
  {
    kind: "risk",
    label: "Risico's en kansen",
    path: "/risicos",
    run: async (where, terms, take) =>
      (
        await prisma.risk.findMany({
          where: where(["title", "description", "externalRef", "theme", "contextFactor", "ownerText"], (c) =>
            c.kind === "risk" ? { number: c.number, type: c.riskType } : null,
          ) as Prisma.RiskWhereInput,
          select: { id: true, number: true, type: true, externalRef: true, title: true, description: true, status: true },
          orderBy: { number: "asc" },
          take,
        })
      ).map((r) => ({
        id: r.id,
        code: riskDisplayCode(r),
        title: r.title,
        meta: [RISK_TYPE_LABEL[r.type], RISK_STATUS_LABEL[r.status]].join(" · "),
        snippet: snippet(r.description, terms),
        href: `/risicos/${r.id}`,
      })),
  },
  {
    kind: "legal",
    label: "Wet- en regelgeving",
    path: "/wetgeving",
    run: async (where, terms, take) =>
      (
        await prisma.legalRequirement.findMany({
          where: where(["title", "article", "subject", "description", "externalRef", "theme", "evidence", "ownerText"], (c) =>
            c.kind === "legal" ? { number: c.number } : null,
          ) as Prisma.LegalRequirementWhereInput,
          select: { id: true, number: true, externalRef: true, title: true, article: true, subject: true, description: true, status: true },
          orderBy: { number: "asc" },
          take,
        })
      ).map((l) => ({
        id: l.id,
        code: legalDisplayCode(l),
        title: [l.title, l.article].filter(Boolean).join(" — "),
        meta: [COMPLIANCE_STATUS_LABEL[l.status], l.subject].filter(Boolean).join(" · "),
        snippet: snippet(l.description, terms),
        href: `/wetgeving/${l.id}`,
      })),
  },
  {
    kind: "report",
    label: "Meldingen",
    path: "/meldingen",
    run: async (where, terms, take) =>
      (
        await prisma.report.findMany({
          where: where(["title", "description", "externalRef", "locationText", "immediateAction", "rootCause", "reporterText"], (c) =>
            c.kind === "report" ? { number: c.number } : null,
          ) as Prisma.ReportWhereInput,
          select: { id: true, number: true, externalRef: true, type: true, title: true, description: true, status: true },
          orderBy: { number: "desc" },
          take,
        })
      ).map((r) => ({
        id: r.id,
        code: reportDisplayCode(r),
        title: r.title,
        meta: [REPORT_TYPE_LABEL[r.type], REPORT_STATUS_LABEL[r.status]].join(" · "),
        snippet: snippet(r.description, terms),
        href: `/meldingen/${r.id}`,
      })),
  },
  {
    kind: "audit",
    label: "Audits",
    path: "/audits",
    run: async (where, terms, take) =>
      (
        await prisma.audit.findMany({
          where: where(["title", "scope", "auditor", "auditee", "conclusion"], (c) =>
            c.kind === "audit" ? { number: c.number } : null,
          ) as Prisma.AuditWhereInput,
          select: { id: true, number: true, title: true, scope: true, conclusion: true, status: true, plannedDate: true, auditor: true },
          orderBy: { plannedDate: "desc" },
          take,
        })
      ).map((a) => ({
        id: a.id,
        code: auditCode(a.number),
        title: a.title,
        meta: [AUDIT_STATUS_LABEL[a.status], String(a.plannedDate.getUTCFullYear()), a.auditor].filter(Boolean).join(" · "),
        snippet: snippet(a.scope || a.conclusion, terms),
        href: `/audits/${a.id}`,
      })),
  },
  {
    kind: "finding",
    label: "Auditbevindingen",
    path: "/audits",
    run: async (where, terms, take) =>
      (
        await prisma.auditFinding.findMany({
          where: where(["description", "rootCause", "audit.title"], (c) =>
            c.kind === "finding" ? { number: c.sub, audit: { number: c.number } } : null,
          ) as Prisma.AuditFindingWhereInput,
          select: {
            id: true,
            number: true,
            description: true,
            classification: true,
            status: true,
            audit: { select: { id: true, number: true, title: true } },
          },
          orderBy: { createdAt: "desc" },
          take,
        })
      ).map((f) => ({
        id: f.id,
        code: findingCode(f.audit.number, f.number),
        title: snippet(f.description, terms, 120),
        meta: [FINDING_CLASS_LABEL[f.classification], FINDING_STATUS_LABEL[f.status], f.audit.title].join(" · "),
        snippet: "",
        href: `/audits/${f.audit.id}/bevindingen/${f.id}`,
      })),
  },
  {
    kind: "aspect",
    label: "Milieuaspecten",
    path: "/milieuaspecten",
    run: async (where, terms, take) =>
      (
        await prisma.environmentalAspect.findMany({
          where: where(["activity", "aspect", "impact", "externalRef", "businessUnit", "locationText", "theme", "controls"], (c) =>
            c.kind === "aspect" ? { number: c.number } : null,
          ) as Prisma.EnvironmentalAspectWhereInput,
          select: { id: true, number: true, externalRef: true, activity: true, aspect: true, impact: true, businessUnit: true, locationText: true },
          orderBy: { number: "asc" },
          take,
        })
      ).map((a) => ({
        id: a.id,
        code: aspectDisplayCode(a),
        title: `${a.activity} — ${a.aspect}`,
        meta: [a.businessUnit, a.locationText].filter(Boolean).join(" · "),
        snippet: snippet(a.impact, terms),
        href: `/milieuaspecten/${a.id}`,
      })),
  },
  {
    kind: "objective",
    label: "Doelstellingen",
    path: "/doelstellingen",
    run: async (where, terms, take) =>
      (
        await prisma.objective.findMany({
          where: where(["title", "description", "externalRef", "indicator"], (c) =>
            c.kind === "objective" ? { number: c.number } : null,
          ) as Prisma.ObjectiveWhereInput,
          select: { id: true, number: true, externalRef: true, title: true, description: true, status: true },
          orderBy: { number: "asc" },
          take,
        })
      ).map((o) => ({
        id: o.id,
        code: objectiveDisplayCode(o),
        title: o.title,
        meta: OBJECTIVE_STATUS_LABEL[o.status],
        snippet: snippet(o.description, terms),
        href: `/doelstellingen/${o.id}`,
      })),
  },
  {
    kind: "document",
    label: "Documenten",
    path: "/documenten",
    run: async (where, _terms, take) =>
      (
        await prisma.document.findMany({
          where: where(["title", "documentNumber", "ownerName"]) as Prisma.DocumentWhereInput,
          select: { id: true, title: true, documentNumber: true, status: true, version: true, ownerName: true },
          orderBy: { title: "asc" },
          take,
        })
      ).map((d) => ({
        id: d.id,
        code: d.documentNumber ?? undefined,
        title: d.title,
        meta: [d.status, d.version && `versie ${d.version}`, d.ownerName].filter(Boolean).join(" · "),
        snippet: "",
        href: `/documenten/${d.id}`,
      })),
  },
  {
    kind: "requirement",
    label: "Normeisen",
    path: "/normen",
    run: async (where, terms, take) =>
      (
        await prisma.normRequirement.findMany({
          where: where(["clause", "title", "description", "norm.code"]) as Prisma.NormRequirementWhereInput,
          select: { id: true, normId: true, clause: true, title: true, description: true, norm: { select: { code: true } } },
          orderBy: [{ norm: { code: "asc" } }, { clause: "asc" }],
          take,
        })
      ).map((r) => ({
        id: r.id,
        code: `${r.norm.code} ${r.clause}`,
        title: r.title,
        meta: r.norm.code,
        snippet: snippet(r.description, terms),
        href: `/normen/${r.normId}/eisen/${r.id}`,
      })),
  },
  {
    kind: "evidence",
    label: "Bewijsbronnen",
    path: "/normen",
    run: async (where, terms, take) =>
      (
        await prisma.evidenceSource.findMany({
          where: where(["name", "description", "link"]) as Prisma.EvidenceSourceWhereInput,
          select: { id: true, name: true, description: true, active: true, _count: { select: { requirements: true } } },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          take,
        })
      ).map((s) => ({
        id: s.id,
        title: s.name,
        meta: `${s._count.requirements} normeis(en)${s.active ? "" : " · niet actief"}`,
        snippet: snippet(s.description, terms),
        href: `/normen/bewijsbronnen/${s.id}`,
      })),
  },
  {
    kind: "matrix",
    label: "Documentenmatrix",
    path: "/documenten",
    run: async (where, terms, take) =>
      (
        await prisma.matrixDocument.findMany({
          where: where(["name", "description", "groupName", "ownerText", "note"]) as Prisma.MatrixDocumentWhereInput,
          select: { id: true, name: true, description: true, groupName: true, active: true, norms: { select: { norm: { select: { code: true } } } } },
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          take,
        })
      ).map((m) => ({
        id: m.id,
        title: m.name,
        meta: [m.groupName, m.norms.map((n) => n.norm.code).join(", "), m.active ? null : "niet actief"].filter(Boolean).join(" · "),
        snippet: snippet(m.description, terms),
        href: `/documenten/matrix#regel-${m.id}`,
      })),
  },
  {
    kind: "process",
    label: "Processen",
    path: "/processen",
    run: async (where, terms, take) =>
      (
        await prisma.process.findMany({
          where: where(["name", "code", "description"]) as Prisma.ProcessWhereInput,
          select: { id: true, code: true, name: true, description: true, status: true, version: true },
          orderBy: { name: "asc" },
          take,
        })
      ).map((p) => ({
        id: p.id,
        code: p.code ?? undefined,
        title: p.name,
        meta: p.status === "RELEASED" ? `Vrijgegeven, versie ${p.version}` : "Concept",
        snippet: snippet(p.description, terms),
        href: `/processen/${p.id}`,
      })),
  },
  {
    kind: "supplier",
    label: "Leveranciers en onderaannemers",
    path: "/leveranciers",
    run: async (where, terms, take) =>
      (
        await prisma.supplier.findMany({
          where: where(["name", "products", "contactName", "notes"]) as Prisma.SupplierWhereInput,
          select: { id: true, name: true, type: true, status: true, products: true },
          orderBy: { name: "asc" },
          take,
        })
      ).map((s) => ({
        id: s.id,
        title: s.name,
        meta: [SUPPLIER_TYPE_LABEL[s.type], SUPPLIER_STATUS_LABEL[s.status]].join(" · "),
        snippet: snippet(s.products, terms),
        href: `/leveranciers/register/${s.id}`,
      })),
  },
];

/** Volgorde van de groepen op de zoekpagina. */
export const SEARCH_KINDS = DEFS.map((d) => ({ kind: d.kind, label: d.label }));

/**
 * Doorzoekt alle onderdelen die de gebruiker mag zien (verborgen onderdelen niet, zie Rollen en rechten).
 * Per soort maximaal `MAX_PER_KIND` resultaten; `more` als er meer zijn.
 */
export async function runSearch(user: RbacUser, q: string, only?: SearchKind): Promise<SearchGroup[]> {
  const terms = searchTerms(q);
  if (!terms.length) return [];
  const codes = terms.map(parseCode).filter((c): c is CodeQuery => !!c);
  const hidden = hiddenModulesFor(user);
  const take = only ? 200 : MAX_PER_KIND;
  const where = (fields: string[], code?: (c: CodeQuery) => object | null) => {
    const byCode = code ? codes.map(code).filter((x): x is object => !!x) : [];
    const text = termsWhere(terms, fields);
    return byCode.length ? { OR: [text, ...byCode] } : text;
  };
  const defs = DEFS.filter((d) => pathVisible(hidden, d.path) && (!only || d.kind === only));
  const results = await Promise.all(defs.map((d) => d.run(where, terms, take + 1)));
  return defs
    .map((d, i) => ({
      kind: d.kind,
      label: d.label,
      listHref: d.path,
      hits: results[i].slice(0, take),
      more: results[i].length > take,
    }))
    .filter((g) => g.hits.length > 0);
}
