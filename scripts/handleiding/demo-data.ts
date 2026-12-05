/**
 * Verzonnen voorbeeldgegevens voor de screenshots in de handleiding (`npm run handleiding:screenshots -- <adres>`).
 * Draait alleen op een database waarvan de naam "handleiding" bevat, na `SEED_DEMO=true npm run db:seed`.
 * Bewust géén klant- of persoonsgegevens: alle namen, nummers en teksten zijn voorbeelden.
 */
import { PrismaClient, type ObjectiveCategory, type ObjectiveStatus, type ReportType, type ComplianceStatus } from "@prisma/client";

const prisma = new PrismaClient();
const url = process.env.DATABASE_URL ?? "";
if (!/handleiding/.test(url)) {
  console.error("Weigert: DATABASE_URL moet naar een database voor de handleiding wijzen (naam met 'handleiding').");
  process.exit(1);
}

const d = (s: string) => new Date(`${s}T00:00:00Z`);
const monthsAgo = (n: number) => {
  const x = new Date();
  x.setUTCMonth(x.getUTCMonth() - n);
  return x;
};
const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000);
async function next(model: "objective" | "report" | "risk" | "legalRequirement") {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const r = await (prisma[model] as any).aggregate({ _max: { number: true } });
  return (r._max.number ?? 0) + 1;
}

async function main() {
  if (await prisma.objective.count()) {
    console.log("Voorbeeldgegevens staan er al.");
    return;
  }
  const users = await prisma.user.findMany();
  const qhse = users.find((u) => u.email === "lokaal@ims.local")!;
  const mk = users.find((u) => u.role === "MIDDENKADER")!;
  const disc = await prisma.discipline.findMany({ orderBy: { sortOrder: "asc" } });
  const norms = await prisma.norm.findMany();
  const iso9001 = norms.find((n) => n.code.includes("9001"));
  const iso14001 = norms.find((n) => n.code.includes("14001"));
  const vca = norms.find((n) => n.code.startsWith("VCA"));

  // Vestigingen
  for (const [i, name] of ["Hoofdkantoor (voorbeeld)", "Werkplaats Oost (voorbeeld)", "Betoncentrale (voorbeeld)"].entries())
    await prisma.location.upsert({ where: { name }, update: {}, create: { name, city: ["Voorbeeldstad", "Oostdorp", "Molendijk"][i], sortOrder: 10 + i } });

  // Doelstellingen met beoordelingen
  const objectives: [string, ObjectiveCategory, string, number, number, string, ObjectiveStatus[], number[]][] = [
    ["Minder ongevallen met verzuim", "SAFETY", "Ongevalsfrequentie (IF)", 4.5, 3.8, "", ["ON_TRACK", "AT_RISK"], [4.4, 4.3]],
    ["Meer meldingen van bijna-ongevallen", "SAFETY", "Aantal meldingen per kwartaal", 12, 30, "meldingen", ["ON_TRACK", "ON_TRACK"], [18, 24]],
    ["Klanttevredenheid omhoog", "CUSTOMER", "Gemiddeld rapportcijfer klantenquête", 7.4, 8, "", ["ON_TRACK"], [7.7]],
    ["Minder dieselverbruik materieel", "CO2", "Liter diesel per draaiuur", 14, 12.5, "l/uur", ["AT_RISK", "OFF_TRACK"], [13.9, 13.8]],
    ["Afval beter scheiden op projecten", "ENVIRONMENT", "Percentage gescheiden afval", 55, 75, "%", ["ON_TRACK", "ACHIEVED"], [68, 76]],
    ["Ziekteverzuim omlaag", "HEALTH", "Verzuimpercentage", 5.2, 4.5, "%", ["ON_TRACK"], [4.9]],
    ["Alle processen beschreven in het IMS", "QUALITY", "Aantal vrijgegeven processen", 2, 12, "processen", ["ON_TRACK"], [6]],
    ["Wettelijke eisen op tijd getoetst", "COMPLIANCE", "Percentage op tijd getoetst", 70, 100, "%", [], []],
  ];
  for (const [i, [title, category, indicator, base, target, unit, statuses, values]] of objectives.entries()) {
    const o = await prisma.objective.create({
      data: {
        number: await next("objective"),
        externalRef: `VB-${String(i + 1).padStart(2, "0")}`,
        title,
        category,
        description: `${title}: voorbeeld van een doelstelling voor de handleiding.`,
        indicator,
        baselineText: `${String(base).replace(".", ",")} ${unit}`.trim(),
        targetText: `${String(target).replace(".", ",")} ${unit}`.trim(),
        baselineValue: base,
        targetValue: target,
        unit: unit || null,
        ownerId: i % 3 === 0 ? mk.id : qhse.id,
        acceptance: "Afgestemd in het directieoverleg en met de bedrijfsonderdelen.",
        feasibility: "Haalbaar met de maatregelen in de actielijst; voortgang elk kwartaal besproken.",
        startDate: d(`${new Date().getUTCFullYear()}-01-01`),
        deadline: d(`${new Date().getUTCFullYear() + 1}-12-31`),
        reviewIntervalMonths: 3,
        disciplineId: i % 4 === 1 ? disc[0]?.id : null,
        norms: { connect: [iso9001, iso14001, vca].filter((n, k) => n && (k === i % 3 || i === 6)).map((n) => ({ id: n!.id })) },
        status: statuses.at(-1) ?? "NOT_ASSESSED",
        currentValue: values.at(-1) ?? null,
        lastReviewDate: statuses.length ? monthsAgo(1) : null,
        nextReviewDate: statuses.length ? daysFromNow(60) : daysFromNow(-10),
      },
    });
    for (const [k, status] of statuses.entries())
      await prisma.objectiveReview.create({
        data: {
          objectiveId: o.id,
          date: monthsAgo(1 + 3 * (statuses.length - 1 - k)),
          status,
          currentValue: values[k],
          explanation: status === "ON_TRACK" || status === "ACHIEVED" ? null : "Loopt achter door de drukte op de projecten; extra toolbox ingepland.",
          userId: qhse.id,
        },
      });
  }

  // Meldingen
  const reports: [ReportType, string, "NEW" | "IN_PROGRESS" | "CLOSED", "LOW" | "MEDIUM" | "HIGH"][] = [
    ["NEAR_MISS", "Losse rijplaat bij de inrit van het werkterrein", "IN_PROGRESS", "MEDIUM"],
    ["UNSAFE_SITUATION", "Steiger zonder leuning bij bouwput", "CLOSED", "HIGH"],
    ["ACCIDENT", "Snijwond bij het slijpen van wapening", "IN_PROGRESS", "MEDIUM"],
    ["COMPLAINT", "Klacht omwonende over geluid in de vroege ochtend", "NEW", "LOW"],
    ["NONCONFORMITY", "Betonmengsel afgeleverd met verkeerde sterkteklasse", "IN_PROGRESS", "HIGH"],
    ["ENVIRONMENTAL_INCIDENT", "Kleine olielekkage bij graafmachine", "CLOSED", "MEDIUM"],
    ["IMPROVEMENT", "Digitale werkvergunning in plaats van papier", "NEW", "LOW"],
  ];
  for (const [i, [type, title, status, severity]] of reports.entries())
    await prisma.report.create({
      data: {
        number: await next("report"),
        type,
        title,
        status,
        severity,
        occurredAt: daysFromNow(-5 - i * 9),
        description: `${title}. Voorbeeldmelding voor de handleiding.`,
        immediateAction: "Plek afgezet en leidinggevende ingelicht.",
        rootCause: status === "CLOSED" ? "Controle bij oplevering niet uitgevoerd." : null,
        reportedById: mk.id,
        ownerId: status === "NEW" ? null : qhse.id,
        disciplineId: disc[i % disc.length]?.id ?? null,
        injury: type === "ACCIDENT" ? "Eerste hulp" : null,
      },
    });

  // Extra risico's
  const risks: [string, "RISK" | "OPPORTUNITY", number, number, string][] = [
    ["Tekort aan gekwalificeerd personeel", "RISK", 4, 4, "Personeel"],
    ["Strengere stikstofregels vertragen projecten", "RISK", 3, 5, "Wetgeving"],
    ["Elektrisch materieel verlaagt brandstofkosten", "OPPORTUNITY", 3, 4, "Energie"],
    ["Storing in planningssoftware", "RISK", 2, 3, "ICT"],
    ["Hergebruik van granulaat in eigen beton", "OPPORTUNITY", 4, 3, "Circulariteit"],
  ];
  for (const [title, type, likelihood, impact, theme] of risks)
    await prisma.risk.create({
      data: {
        number: await next("risk"),
        title,
        type,
        category: type === "OPPORTUNITY" ? "STRATEGIC" : "QUALITY",
        likelihoodBefore: likelihood,
        impactBefore: impact,
        theme,
        origin: "Contextanalyse",
        ownerText: "QHSE",
        lastReviewedAt: monthsAgo(4),
        createdById: qhse.id,
      },
    });

  // Extra wettelijke eisen met toetsing
  const legal: [string, string, ComplianceStatus][] = [
    ["Activiteitenbesluit milieubeheer", "Art. 2.1", "COMPLIANT"],
    ["Arbeidsomstandighedenwet", "Art. 5 (RI&E)", "COMPLIANT"],
    ["Besluit bodemkwaliteit", "Art. 28", "PARTIAL"],
    ["Wet milieubeheer", "Energiebesparingsplicht", "NOT_ASSESSED"],
    ["Arbobesluit", "Art. 6.11 (geluid)", "NON_COMPLIANT"],
  ];
  for (const [title, article, status] of legal) {
    const req = await prisma.legalRequirement.create({
      data: {
        number: await next("legalRequirement"),
        title,
        article,
        description: `Voorbeeld van een wettelijke eis: ${title}, ${article}.`,
        theme: "Milieu & veiligheid",
        status,
        ownerId: mk.id,
        lastReviewDate: status === "NOT_ASSESSED" ? null : monthsAgo(5),
        nextReviewDate: status === "NOT_ASSESSED" ? daysFromNow(-3) : daysFromNow(200),
        reviewIntervalMonths: 12,
      },
    });
    if (status !== "NOT_ASSESSED")
      await prisma.complianceAssessment.create({
        data: {
          legalRequirementId: req.id,
          date: monthsAgo(5),
          status,
          explanation: "Getoetst aan de hand van de vergunning en het logboek.",
          assessedById: mk.id,
        },
      });
  }

  // Leveranciers met een beoordelingsronde
  const suppliers = ["Bouwmaterialen Voorbeeld BV", "Grondverzet De Proef", "Steigerbouw Model", "Transport Testweg", "Betonpomp Fictief"];
  const round = await prisma.supplierEvaluationRound.create({
    data: { year: new Date().getUTCFullYear(), version: `${new Date().getUTCFullYear()}.01`, dueDate: d(`${new Date().getUTCFullYear()}-12-31`) },
  });
  for (const [i, name] of suppliers.entries()) {
    const s = await prisma.supplier.create({
      data: {
        name,
        type: i % 2 ? "SUBCONTRACTOR" : "SUPPLIER",
        critical: true,
        products: ["Bouwstoffen", "Grondwerk", "Steigers", "Transport", "Betonpompen"][i],
      },
    });
    await prisma.supplierEvaluation.create({ data: { roundId: round.id, supplierId: s.id, evaluatorId: i % 2 ? mk.id : qhse.id } });
  }
  // Auditprogramma: een paar regels met geplande kwartalen (P), gekoppeld aan de voorbeeldaudits
  const y = new Date().getUTCFullYear();
  const audits = await prisma.audit.findMany({ orderBy: { plannedDate: "asc" } });
  const program: [string, string, string, number | null, "INTERNAL" | "EXTERNAL", [number, number][], number[]][] = [
    [
      "A. Systeem",
      "S",
      "Systeem- en directieaudit",
      12,
      "INTERNAL",
      [
        [y + 1, 2],
        [y + 2, 2],
      ],
      [],
    ],
    [
      "A. Systeem",
      "V",
      "VCA-systeemaudit",
      12,
      "INTERNAL",
      [
        [y + 1, 3],
        [y + 2, 3],
      ],
      [],
    ],
    ["B. Processen en locaties", "P1", "Productie beton", 36, "INTERNAL", [[y + 2, 1]], [0]],
    ["B. Processen en locaties", "P2", "Infra-projecten", 36, "INTERNAL", [[y + 1, 4]], []],
    ["B. Processen en locaties", "P3", "Werkplaats en materieel", 36, "INTERNAL", [[y + 1, 1]], []],
    ["C. Extern", "E1", "Certificatie ISO 9001 / ISO 14001", 12, "EXTERNAL", [[y + 2, 1]], [1]],
  ];
  for (const [i, [group, code, name, frequencyMonths, kind, marks, auditIdx]] of program.entries())
    await prisma.auditProgramItem.create({
      data: {
        group,
        code,
        name,
        frequencyMonths,
        kind,
        auditor: kind === "EXTERNAL" ? "Certificerende instelling" : "Intern",
        norms: "ISO 9001, ISO 14001",
        sortOrder: i,
        marks: { create: marks.map(([year, quarter]) => ({ year, quarter })) },
        audits: { connect: auditIdx.filter((k) => audits[k]).map((k) => ({ id: audits[k].id })) },
      },
    });

  console.log("Voorbeeldgegevens voor de handleiding toegevoegd.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
