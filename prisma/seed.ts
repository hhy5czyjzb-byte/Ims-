/**
 * Basisvulling van de database. Idempotent: kan veilig vaker gedraaid worden.
 *
 *   npm run db:seed                 → normen, disciplines, locatie, functies (+ testgebruikers lokaal)
 *   SEED_DEMO=true npm run db:seed  → idem, plus een voorbeeldproces en voorbeeldacties
 *
 * Normeisen: alleen de hoofdstukstructuur (High Level Structure) van ISO 9001 en
 * ISO 14001 is ingevuld. De overige normen staan klaar zonder eisen; QHSE vult die
 * in via Normenbeheer (de normteksten zelf zijn auteursrechtelijk beschermd).
 */
import { PrismaClient, type NormCategory } from "@prisma/client";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { determineAspectSignificance, parseSignificanceRule, SIGNIFICANCE_RULE_KEY } from "../src/lib/aspects";
import { CO2_REPORT_KEY, REPORT_IMAGES_KEY, parseReportImages, parseReportTexts, reportTextSchema, textsFromFile } from "../src/lib/co2-report";
import { migrateReportPhotos } from "../src/lib/co2-report-migrate";

const prisma = new PrismaClient();

type Req = [clause: string, title: string, children?: Req[]];

const HLS_COMMON = {
  context: (scope: string, system: string): Req => [
    "4",
    "Context van de organisatie",
    [
      ["4.1", "Inzicht in de organisatie en haar context"],
      ["4.2", "Inzicht in de behoeften en verwachtingen van belanghebbenden"],
      ["4.3", `Vaststellen van het toepassingsgebied van het ${scope}`],
      ["4.4", system],
    ],
  ],
};

const ISO_9001: Req[] = [
  HLS_COMMON.context("kwaliteitsmanagementsysteem", "Kwaliteitsmanagementsysteem en de processen ervan"),
  [
    "5",
    "Leiderschap",
    [
      ["5.1", "Leiderschap en betrokkenheid"],
      ["5.2", "Beleid"],
      ["5.3", "Rollen, verantwoordelijkheden en bevoegdheden binnen de organisatie"],
    ],
  ],
  [
    "6",
    "Planning",
    [
      ["6.1", "Maatregelen om risico's en kansen te behandelen"],
      ["6.2", "Kwaliteitsdoelstellingen en planning om deze te bereiken"],
      ["6.3", "Planning van wijzigingen"],
    ],
  ],
  [
    "7",
    "Ondersteuning",
    [
      [
        "7.1",
        "Middelen",
        [
          ["7.1.1", "Algemeen"],
          ["7.1.2", "Personen"],
          ["7.1.3", "Infrastructuur"],
          ["7.1.4", "Omgeving voor het uitvoeren van processen"],
          ["7.1.5", "Middelen voor monitoren en meten"],
          ["7.1.6", "Kennis van de organisatie"],
        ],
      ],
      ["7.2", "Competentie"],
      ["7.3", "Bewustzijn"],
      ["7.4", "Communicatie"],
      ["7.5", "Gedocumenteerde informatie"],
    ],
  ],
  [
    "8",
    "Uitvoering",
    [
      ["8.1", "Operationele planning en beheersing"],
      ["8.2", "Eisen voor producten en diensten"],
      ["8.3", "Ontwerp en ontwikkeling van producten en diensten"],
      ["8.4", "Beheersing van extern geleverde processen, producten en diensten"],
      ["8.5", "Productie en dienstverlening"],
      ["8.6", "Vrijgave van producten en diensten"],
      ["8.7", "Beheersing van niet-conforme outputs"],
    ],
  ],
  [
    "9",
    "Evaluatie van de prestaties",
    [
      ["9.1", "Monitoren, meten, analyseren en evalueren"],
      ["9.2", "Interne audit"],
      ["9.3", "Directiebeoordeling"],
    ],
  ],
  [
    "10",
    "Verbetering",
    [
      ["10.1", "Algemeen"],
      ["10.2", "Afwijkingen en corrigerende maatregelen"],
      ["10.3", "Continue verbetering"],
    ],
  ],
];

const ISO_14001: Req[] = [
  HLS_COMMON.context("milieumanagementsysteem", "Milieumanagementsysteem"),
  [
    "5",
    "Leiderschap",
    [
      ["5.1", "Leiderschap en betrokkenheid"],
      ["5.2", "Milieubeleid"],
      ["5.3", "Rollen, verantwoordelijkheden en bevoegdheden binnen de organisatie"],
    ],
  ],
  [
    "6",
    "Planning",
    [
      [
        "6.1",
        "Maatregelen om risico's en kansen te behandelen",
        [
          ["6.1.1", "Algemeen"],
          ["6.1.2", "Milieuaspecten"],
          ["6.1.3", "Bindende verplichtingen"],
          ["6.1.4", "Planning van maatregelen"],
        ],
      ],
      ["6.2", "Milieudoelstellingen en planning om deze te bereiken"],
    ],
  ],
  [
    "7",
    "Ondersteuning",
    [
      ["7.1", "Middelen"],
      ["7.2", "Competentie"],
      ["7.3", "Bewustzijn"],
      ["7.4", "Communicatie"],
      ["7.5", "Gedocumenteerde informatie"],
    ],
  ],
  [
    "8",
    "Uitvoering",
    [
      ["8.1", "Operationele planning en beheersing"],
      ["8.2", "Voorbereid zijn op en reageren op noodsituaties"],
    ],
  ],
  [
    "9",
    "Evaluatie van de prestaties",
    [
      [
        "9.1",
        "Monitoring, meting, analyse en evaluatie",
        [
          ["9.1.1", "Algemeen"],
          ["9.1.2", "Evaluatie van de naleving"],
        ],
      ],
      ["9.2", "Interne audit"],
      ["9.3", "Directiebeoordeling"],
    ],
  ],
  [
    "10",
    "Verbetering",
    [
      ["10.1", "Algemeen"],
      ["10.2", "Afwijkingen en corrigerende maatregelen"],
      ["10.3", "Continue verbetering"],
    ],
  ],
];

const CO2_NORM_DESCRIPTION =
  "Handboek 4.0, trede 1. Deel 1 (energie- en CO2-managementsysteem) geldt voor elke trede, deel 2 bevat de eisen van trede 1 per invalshoek A–D. De eisen komen uit het inlezen van de interne audit.";

const NORMS: { code: string; name: string; version?: string; category: NormCategory; description?: string; requirements?: Req[] }[] = [
  { code: "ISO 9001", name: "Kwaliteitsmanagementsystemen — Eisen", version: "2015", category: "QUALITY", requirements: ISO_9001 },
  {
    code: "ISO 14001",
    name: "Milieumanagementsystemen — Eisen met richtlijnen voor gebruik",
    version: "2015",
    category: "ENVIRONMENT",
    requirements: ISO_14001,
  },
  {
    code: "CO2-prestatieladder",
    name: "CO2-Prestatieladder (SKAO)",
    category: "CO2",
    description: CO2_NORM_DESCRIPTION,
  },
  { code: "SCL", name: "Safety Culture Ladder", category: "SAFETY", description: "Eisen nog in te voeren door QHSE." },
  {
    code: "VCA**",
    name: "VCA** — Veiligheid, gezondheid en milieu Checklist Aannemers",
    category: "SAFETY",
    description: "Gedeeltelijk van toepassing; welke onderdelen is een open punt.",
  },
  { code: "BRL 2000", name: "BRL 2000", category: "PRODUCT", description: "Eisen nog in te voeren door QHSE." },
  { code: "BRL 7000", name: "BRL 7000", category: "PRODUCT", description: "Eisen nog in te voeren door QHSE." },
  { code: "SVMS-007", name: "SVMS-007", category: "PRODUCT", description: "Eisen nog in te voeren door QHSE." },
  { code: "SC-530", name: "Asbestcertificering SC-530 (asbestinventarisatie)", category: "SAFETY", description: "Eisen nog in te voeren door QHSE." },
  { code: "SC-540", name: "Asbestcertificering SC-540 (asbestverwijdering)", category: "SAFETY", description: "Eisen nog in te voeren door QHSE." },
  // BRL's voor grondbank en granulaat: nummers nog te bevestigen (open punt) — toevoegen via Normenbeheer.
];

const DISCIPLINES = ["Infra", "Beton", "Prefab", "Afval/Transport", "Asbestinventarisatie"]; // BU's volgens het eigen register ("Groep" = bedrijfsbreed)
const LOCATIONS = [{ name: "Groenlo", address: "Hoofdvestiging" }];
const FUNCTIONS = [
  "Directeur",
  "QHSE-coördinator",
  "Bedrijfsleider",
  "Projectleider",
  "Werkvoorbereider",
  "Uitvoerder",
  "Productieleider",
  "Ploegleider",
  "Inkoper",
  "Planner",
  "Medewerker productie",
];

async function upsertRequirements(normId: string, reqs: Req[], parentId: string | null = null) {
  let order = 0;
  for (const [clause, title, children] of reqs) {
    order += 10;
    const r = await prisma.normRequirement.upsert({
      where: { normId_clause: { normId, clause } },
      update: {},
      create: { normId, clause, title, parentId, sortOrder: order },
    });
    if (children) await upsertRequirements(normId, children, r.id);
  }
}

async function main() {
  console.log("Seed: normen…");
  let order = 0;
  for (const n of NORMS) {
    order += 10;
    const norm = await prisma.norm.upsert({
      where: { code: n.code },
      update: {},
      create: { code: n.code, name: n.name, version: n.version, category: n.category, description: n.description, sortOrder: order },
    });
    if (n.requirements) await upsertRequirements(norm.id, n.requirements);
  }

  console.log("Seed: disciplines, locaties, functies…");
  for (const [i, name] of DISCIPLINES.entries()) {
    await prisma.discipline.upsert({ where: { name }, update: {}, create: { name, sortOrder: (i + 1) * 10 } });
  }
  for (const l of LOCATIONS) {
    await prisma.location.upsert({ where: { name: l.name }, update: {}, create: l });
  }
  for (const name of FUNCTIONS) {
    await prisma.jobFunction.upsert({ where: { name }, update: {}, create: { name } });
  }

  // Energiedragers voor de CO2-prestatieladder — zónder emissiefactoren: QHSE voert de actuele
  // factoren in vanuit CO2emissiefactoren.nl (in de demodata staan voorbeeldwaarden).
  console.log("Seed: energiedragers…");
  const CARRIERS: { name: string; unit: string; category: "FUEL" | "GAS" | "ELECTRICITY" | "TRAVEL"; defaultScope: number; aliases?: string }[] = [
    { name: "Diesel (B7)", unit: "liter", category: "FUEL", defaultScope: 1, aliases: "diesel, gasolie, B7" },
    { name: "HVO100", unit: "liter", category: "FUEL", defaultScope: 1, aliases: "HVO, HVO 100" },
    { name: "Benzine (E10)", unit: "liter", category: "FUEL", defaultScope: 1, aliases: "benzine, euro95, E10" },
    { name: "Aardgas", unit: "m3", category: "GAS", defaultScope: 1, aliases: "gas" },
    { name: "Propaan", unit: "liter", category: "GAS", defaultScope: 1, aliases: "LPG" },
    { name: "Elektriciteit (grijs)", unit: "kWh", category: "ELECTRICITY", defaultScope: 2, aliases: "elektriciteit, stroom, grijze stroom" },
    { name: "Elektriciteit (groen, NL wind)", unit: "kWh", category: "ELECTRICITY", defaultScope: 2, aliases: "groene stroom, windstroom" },
    { name: "Zakelijke km privéauto", unit: "km", category: "TRAVEL", defaultScope: 3, aliases: "declaratiekilometers, privé auto km" },
  ];
  for (const [i, c] of CARRIERS.entries()) {
    await prisma.energyCarrier.upsert({ where: { name: c.name }, update: {}, create: { ...c, sortOrder: (i + 1) * 10 } });
  }

  // Alleen in de lokale modus: lokale gebruiker en testgebruikers (niet online, niet in de wachtwoord- of Microsoft 365-modus).
  const localMode = process.env.AUTH_MODE === "local" || (!process.env.AUTH_MODE && !process.env.AZURE_AD_CLIENT_ID);
  if (localMode) {
    console.log("Seed: lokale gebruiker en testgebruikers (lokale modus)…");
    await prisma.user.upsert({
      where: { email: "lokaal@ims.local" },
      update: {},
      create: { email: "lokaal@ims.local", name: process.env.LOCAL_USER_NAME || "Eelco", role: "QHSE" },
    });
    const testUsers = [
      { email: "test.qhse@ims.local", name: "Test QHSE", role: "QHSE" as const },
      { email: "test.directie@ims.local", name: "Test Directie", role: "DIRECTIE" as const },
      { email: "test.middenkader@ims.local", name: "Test Middenkader", role: "MIDDENKADER" as const },
      { email: "test.auditor@ims.local", name: "Test Auditor", role: "AUDITOR" as const },
    ];
    for (const u of testUsers) await prisma.user.upsert({ where: { email: u.email }, update: {}, create: u });
  }

  if (process.env.SEED_DEMO === "true") {
    await seedDemo();
    await seedDemoRisks();
    await seedDemoAudits();
    await seedDemoLegal();
    await seedDemoAspects();
    await seedDemoCo2();
  }
  await recalcAspectSignificance();
  await seedReportTexts();
  await seedChoiceLists();
  await seedSupplierCriteria();
  await seedContextNormLinks();
  await seedNotApplicable();
  await seedCo2Trede();
  await seedCo2Projects();
  await seedDeviationProcess();
  if (await migrateReportPhotos()) console.log("Seed: foto's van het CO2-jaarverslag naar de teksten verplaatst.");
  console.log("Seed klaar.");
}

/** Versie van de standaardteksten van het CO2-jaarverslag; ophogen om nieuwe lege onderdelen nog eens aan te vullen. */
const REPORT_SEED_VERSION = "2025-2";
const REPORT_SEED_KEY = "co2.report.seeded";

/**
 * Foto's die versie "2025-1" automatisch toevoegde (sha-256). Op verzoek komen eerst alleen de teksten in de app:
 * koppelingen naar precies deze foto's worden bij de overgang naar "2025-2" weer weggehaald.
 */
const SEEDED_PHOTO_HASHES = new Set([
  "4228e2ef958c69f86da10bdad468fb25fe5979209e77bc4a88a9fd7a11e25a34", // boundary
  "f5780c0456b39b362adb4b396613d04d057762b68de74f07ae27a40d4f791538", // closing
  "75200825cc55df5bbd970bc96f7cd4b75573ae10a07b1c8a65400b4fe3294352", // cover
  "82d3a863e2b426a954ea438bffb44cddd0d9a56c456c9d6f40d1f7389c3229b8", // energyReview
  "9bb9472dbc0b61f86a807c1f3c77d93258411317fe3fd91096805b98de28183a", // flexibility
  "f5ab78d9feeec55726825085da6ce2a8dd3d33da3fb70228a380448218b20216", // justification
  "5054fd3ad35b14042bbb6a2380a346023ad4d0a4083492a66e64eda90b905ea0", // legalRisk
  "05a04e2c5b5a542fb03f2b7045b175331f031a3d471903051d05eec231acd05f", // maatregel2
  "64b7dba955e387d2ce8103e2296d86db202698c5f56215e71cdf7b565ccec74c", // maatregel3
  "d94b3758617afd424c60d5683910337df1805a1f9a63aa1b8f0e2f5b96fa6655", // maatregel4
  "e047845d2117d01de845bd382835d09e2480b604c8843c2297f0abbcba62577f", // maatregel5
  "32665537776fc76f30bed4b61e35bb09beb5370e9f131aa3e3b7b4caeaf556ad", // organisation
  "63aa94b63ef82f04ab8a78b6d3fe345870d895a40915b81c27dbdee7d1517309", // partnersText
  "10636c6760fd892e71ddef2339be6e3af48c7434c8b8302810e701f3d4edbaa4", // projects
  "ed990595cdc4fd2ef83fefd83927c19e24da4470024a0b85cf698b2118ce3e7f", // strategy
]);

/**
 * Teksten van het CO2-jaarverslag 2025 (zonder persoonsgegevens; `prisma/data/co2-jaarverslag/teksten.json`) één keer
 * aanvullen: alleen onderdelen die nog leeg zijn, nooit wat QHSE al heeft ingevuld. Daarna niet opnieuw (marker
 * `co2.report.seeded`), zodat een bewust leeggemaakt onderdeel leeg blijft. Foto's voegt QHSE zelf toe in de app.
 */
/**
 * Criteria leveranciersbeoordeling: de standaardset (`DEFAULT_CRITERIA`, versie `CRITERIA_SET_VERSION`). Een nieuwe versie
 * vervangt de criteria alleen als er nog geen beoordelingen mee zijn ingevuld; anders blijven ze (en hun scores) staan.
 * Leveranciers zelf niet (klantgegevens).
 */
async function seedSupplierCriteria() {
  const { CRITERIA_SET_VERSION, DEFAULT_CRITERIA } = await import("../src/lib/supplier-evaluation");
  const key = "suppliers.criteria.set";
  const marker = await prisma.appSetting.findUnique({ where: { key } });
  if (marker?.value === CRITERIA_SET_VERSION) return;
  const used = await prisma.supplierScore.count({ where: { criterionId: { not: null } } });
  if (!used) {
    await prisma.supplierCriterion.deleteMany();
    await prisma.supplierCriterion.createMany({
      data: DEFAULT_CRITERIA.map((c, i) => ({
        category: c.category,
        description: c.description,
        scoreType: c.scoreType,
        onlyWithoutVca: c.onlyWithoutVca ?? false,
        deriveFrom: c.deriveFrom ?? null,
        helpSource: c.helpSource ?? null,
        sortOrder: (i + 1) * 10,
      })),
    });
  }
  await prisma.appSetting.upsert({ where: { key }, create: { key, value: CRITERIA_SET_VERSION }, update: { value: CRITERIA_SET_VERSION } });
}

/**
 * Context en stakeholders als bewijs in Normenbeheer: één keer (marker) een bewijsbron "Context- en stakeholderanalyse" met
 * paragraaf 4.1 en 4.2 van alle actieve normen, als er nog geen bron voor dit onderdeel is. QHSE past het daarna aan op de
 * contextpagina of onder Normenbeheer → Bewijsbronnen; een lege keuze wordt niet opnieuw gevuld.
 */
async function seedContextNormLinks() {
  const key = "context.normlinks.seeded";
  if (await prisma.appSetting.findUnique({ where: { key } })) return;
  if (!(await prisma.evidenceSource.count({ where: { moduleKey: "context" } }))) {
    const reqs = await prisma.normRequirement.findMany({ where: { clause: { in: ["4.1", "4.2"] }, norm: { active: true } }, select: { id: true } });
    await prisma.evidenceSource.create({
      data: {
        name: "Context- en stakeholderanalyse",
        moduleKey: "context",
        description: "De vastgestelde context- en stakeholderanalyse met contextfactoren, stakeholders en verplichtingen.",
        requirements: { connect: reqs.map((r) => ({ id: r.id })) },
      },
    });
  }
  await prisma.appSetting.upsert({ where: { key }, create: { key, value: "1" }, update: { value: "1" } });
}

/**
 * ISO 9001 8.3 (ontwerp en ontwikkeling) is bij Rouwmaat niet van toepassing: uitgesloten in het toepassingsgebied en in het
 * management statement. Eén keer zetten (marker); daarna beheert QHSE dit in de app (Normdekking → n.v.t. / Van toepassing).
 */
async function seedNotApplicable() {
  const key = "norms.notapplicable.seeded";
  if (await prisma.appSetting.findUnique({ where: { key } })) return;
  await prisma.normRequirement.updateMany({
    where: { clause: "8.3", norm: { code: "ISO 9001" }, notApplicable: false },
    data: {
      notApplicable: true,
      notApplicableReason: "Geen ontwerp en ontwikkeling: uitgesloten in het toepassingsgebied (management statement).",
    },
  });
  await prisma.appSetting.upsert({ where: { key }, create: { key, value: "1" }, update: { value: "1" } });
}

/**
 * CO2-Prestatieladder: Rouwmaat certificeert op trede 1. Eisen van trede 2 of hoger (deel 2, nummer 2.A.1 enz.) die al in de
 * app staan, worden één keer n.v.t. (marker); daarna beheert QHSE dit in de app. Deel 1 geldt voor elke trede en blijft.
 */
async function seedCo2Trede() {
  const key = "norms.co2trede.seeded";
  if (await prisma.appSetting.findUnique({ where: { key } })) return;
  const { co2TredeReason } = await import("../src/lib/co2-trede");
  const reqs = await prisma.normRequirement.findMany({
    where: { norm: { code: "CO2-prestatieladder" }, notApplicable: false },
    select: { id: true, clause: true },
  });
  for (const r of reqs) {
    const reason = co2TredeReason(r.clause);
    if (reason) await prisma.normRequirement.update({ where: { id: r.id }, data: { notApplicable: true, notApplicableReason: reason } });
  }
  await prisma.appSetting.upsert({ where: { key }, create: { key, value: "1" }, update: { value: "1" } });
}

/**
 * CO2-Prestatieladderprojecten: zolang er geen instelling is, één keer "geen projecten" zetten, zodat de projecteisen
 * (deel-eisen "Project", 4.3, 7.3c, 1.C.2-1b, 1.D.1-1b) n.v.t. worden. Daarna beheert QHSE dit op CO2 → Instellingen.
 */
async function seedCo2Projects() {
  // De oude standaardomschrijving van de norm bijwerken (alleen als die nog ongewijzigd is).
  await prisma.norm.updateMany({
    where: { code: "CO2-prestatieladder", description: "Eisen per niveau en invalshoek nog in te voeren door QHSE." },
    data: { description: CO2_NORM_DESCRIPTION },
  });
  const { CO2_PROJECTS_KEY, applyCo2Projects } = await import("../src/lib/co2-projects");
  if (await prisma.appSetting.findUnique({ where: { key: CO2_PROJECTS_KEY } })) return;
  await applyCo2Projects(prisma, false);
}

/**
 * Eerste proces in de module Processen: "Afwijkingen en corrigerende maatregelen" (de procedure, zoals het in het IMS werkt),
 * met stappen, termijnen, RACI en overgangen. Eén keer (marker = id van het proces); daarna beheert QHSE het in de app, en een
 * verwijderd proces komt niet terug. Geen persoonsgegevens: RACI op functie, proceseigenaar leeg.
 */
async function seedDeviationProcess() {
  const { DEVIATION_PROCESS_KEY, DEVIATION_PROCESS, DEVIATION_REQUIREMENTS, DEVIATION_FLOW_KEY, DEVIATION_FLOW_VERSION } =
    await import("../src/lib/deviation-process");
  const marker = await prisma.appSetting.findUnique({ where: { key: DEVIATION_PROCESS_KEY } });
  let processId = marker?.value ?? null;
  if (!marker) {
    const requirements: { id: string }[] = [];
    for (const [code, clause] of DEVIATION_REQUIREMENTS) {
      const req = await prisma.normRequirement.findFirst({ where: { clause, norm: { code } }, select: { id: true } });
      if (req) requirements.push(req);
    }
    const created = await prisma.process.create({ data: { ...DEVIATION_PROCESS, sortOrder: 1, requirements: { connect: requirements } } });
    processId = created.id;
    await prisma.appSetting.create({ data: { key: DEVIATION_PROCESS_KEY, value: created.id } });
    console.log("Seed: proces afwijkingen en corrigerende maatregelen…");
  }
  // Opzet met schema (beslispunten, overgangen, volledige RACI): één keer per versie toepassen.
  const flow = await prisma.appSetting.findUnique({ where: { key: DEVIATION_FLOW_KEY } });
  if (flow?.value === DEVIATION_FLOW_VERSION) return;
  if (processId && (await prisma.process.findUnique({ where: { id: processId }, select: { id: true } }))) {
    await applyDeviationFlow(processId);
    console.log("Seed: processchema afwijkingen (beslispunten, overgangen en RACI)…");
  }
  await prisma.appSetting.upsert({
    where: { key: DEVIATION_FLOW_KEY },
    create: { key: DEVIATION_FLOW_KEY, value: DEVIATION_FLOW_VERSION },
    update: { value: DEVIATION_FLOW_VERSION },
  });
}

/**
 * Zet het proces om naar de stappen van DEVIATION_STEPS: bestaande stappen (op naam of eerdere naam) houden hun omschrijving
 * en termijn en worden hernoemd; nieuwe stappen komen erbij; RACI op functie en overgangen worden volgens de opzet gezet
 * (toelichtingen bij gelijkblijvende toewijzingen blijven). Eigen extra stappen blijven achteraan staan.
 */
async function applyDeviationFlow(processId: string) {
  const { DEVIATION_STEPS, DEVIATION_FUNCTIONS } = await import("../src/lib/deviation-process");
  const fn = new Map<string, string>();
  for (const name of DEVIATION_FUNCTIONS) fn.set(name, (await prisma.jobFunction.upsert({ where: { name }, update: {}, create: { name } })).id);
  const existing = await prisma.processStep.findMany({ where: { processId }, include: { raci: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
  const used = new Set<string>();
  const find = (...names: (string | undefined)[]) =>
    existing.find((e) => !used.has(e.id) && names.some((n) => n && n.toLowerCase() === e.name.trim().toLowerCase()));
  const fixText = (v: string | null) =>
    v
      ?.replace("dan terug naar stap 4.", "dan terug naar de oorzaakanalyse.")
      .replace("volgens de termijn van stap 6.", "volgens de termijn van de stap Uitvoeren.") ?? null;
  const idByKey = new Map<string, string>();
  for (const [i, s] of DEVIATION_STEPS.entries()) {
    const match = find(s.name, s.previousName);
    const base = { name: s.name, type: s.type, sortOrder: (i + 1) * 10 };
    let stepId: string;
    if (match) {
      used.add(match.id);
      stepId = match.id;
      await prisma.processStep.update({
        where: { id: match.id },
        data: s.replaceText
          ? { ...base, description: s.description, term: s.term, imsLink: s.imsLink }
          : { ...base, description: fixText(match.description), imsLink: match.imsLink ?? s.imsLink },
      });
      // RACI op functie volgens de opzet; toelichting blijft bij een gelijke toewijzing.
      const want = new Map(s.raci.map((r) => [`${r.type}:${fn.get(r.fn)}`, r.note ?? null]));
      const keep = match.raci.filter((r) => r.jobFunctionId && want.has(`${r.type}:${r.jobFunctionId}`));
      await prisma.raciAssignment.deleteMany({ where: { stepId, jobFunctionId: { not: null }, id: { notIn: keep.map((r) => r.id) } } });
      for (const r of keep) {
        const note = want.get(`${r.type}:${r.jobFunctionId}`);
        if (!r.note && note) await prisma.raciAssignment.update({ where: { id: r.id }, data: { note } });
      }
      const have = new Set(keep.map((r) => `${r.type}:${r.jobFunctionId}`));
      await prisma.raciAssignment.createMany({
        data: s.raci
          .filter((r) => !have.has(`${r.type}:${fn.get(r.fn)}`))
          .map((r) => ({ stepId, type: r.type, jobFunctionId: fn.get(r.fn)!, note: r.note ?? null })),
      });
      await prisma.processStepTransition.deleteMany({ where: { fromStepId: stepId } });
    } else {
      const created = await prisma.processStep.create({
        data: {
          ...base,
          processId,
          description: s.description,
          term: s.term,
          imsLink: s.imsLink,
          raci: { create: s.raci.map((r) => ({ type: r.type, jobFunctionId: fn.get(r.fn)!, note: r.note ?? null })) },
        },
      });
      stepId = created.id;
    }
    idByKey.set(s.key, stepId);
  }
  // Eigen extra stappen achteraan, in hun eigen volgorde.
  let order = (DEVIATION_STEPS.length + 1) * 10;
  for (const e of existing) if (!used.has(e.id)) await prisma.processStep.update({ where: { id: e.id }, data: { sortOrder: (order += 10) } });
  for (const s of DEVIATION_STEPS) {
    await prisma.processStepTransition.createMany({
      data: s.next.map((t, j) => ({ fromStepId: idByKey.get(s.key)!, toStepId: idByKey.get(t.to)!, label: t.label ?? null, sortOrder: j })),
      skipDuplicates: true,
    });
  }
}

/** Keuzelijsten (Stamgegevens): standaardwaarden alleen voor lijsten die nog helemaal leeg zijn. */
async function seedChoiceLists() {
  const { CHOICE_LISTS } = await import("../src/lib/choice-lists");
  for (const def of CHOICE_LISTS) {
    if (!def.defaults.length || (await prisma.choiceOption.count({ where: { list: def.key } }))) continue;
    await prisma.choiceOption.createMany({ data: def.defaults.map((label, i) => ({ list: def.key, label, sortOrder: (i + 1) * 10 })), skipDuplicates: true });
  }
}

async function seedReportTexts() {
  const file = join(process.cwd(), "prisma", "data", "co2-jaarverslag", "teksten.json");
  if (!existsSync(file)) return;
  const done = await prisma.appSetting.findUnique({ where: { key: REPORT_SEED_KEY } });
  if (done?.value === REPORT_SEED_VERSION) return;

  if (done?.value === "2025-1") {
    // Automatisch toegevoegde foto's van de vorige versie weer loskoppelen (de afbeeldingen zelf blijven bewaard).
    const row = await prisma.appSetting.findUnique({ where: { key: REPORT_IMAGES_KEY } });
    const images = parseReportImages(row?.value);
    const ids = Object.values(images);
    const seeded = ids.length ? await prisma.reviewImage.findMany({ where: { id: { in: ids } }, select: { id: true, hash: true } }) : [];
    const drop = new Set(seeded.filter((i) => SEEDED_PHOTO_HASHES.has(i.hash)).map((i) => i.id));
    if (drop.size) {
      for (const [slot, id] of Object.entries(images)) if (drop.has(id)) delete images[slot as keyof typeof images];
      await prisma.appSetting.update({ where: { key: REPORT_IMAGES_KEY }, data: { value: JSON.stringify(images) } });
      console.log(`Seed: ${drop.size} automatisch toegevoegde foto('s) van het CO2-jaarverslag weer weggehaald.`);
    }
  }

  console.log("Seed: teksten CO2-jaarverslag (alleen lege onderdelen)…");
  const defaults = textsFromFile(readFileSync(file, "utf8"));
  const current = parseReportTexts((await prisma.appSetting.findUnique({ where: { key: CO2_REPORT_KEY } }))?.value);
  const merged = { ...current };
  let filled = 0;
  for (const [k, v] of Object.entries(defaults) as [keyof typeof current, string][]) {
    if (!current[k]?.trim() && v) {
      merged[k] = v;
      filled++;
    }
  }
  if (filled) {
    const value = JSON.stringify(reportTextSchema.parse(merged));
    await prisma.appSetting.upsert({ where: { key: CO2_REPORT_KEY }, create: { key: CO2_REPORT_KEY, value }, update: { value } });
  }
  await prisma.appSetting.upsert({
    where: { key: REPORT_SEED_KEY },
    create: { key: REPORT_SEED_KEY, value: REPORT_SEED_VERSION },
    update: { value: REPORT_SEED_VERSION },
  });
  console.log(`  ${filled} tekst(en) aangevuld.`);
}

/**
 * Significantie van alle milieuaspecten opnieuw bepalen met de geldende regel (ingesteld door QHSE, anders de standaard).
 * Draait bij elke deploy, zodat een gewijzigde standaardregel ook bestaande aspecten bijwerkt. Alleen gewijzigde regels worden opgeslagen.
 */
async function recalcAspectSignificance() {
  const setting = await prisma.appSetting.findUnique({ where: { key: SIGNIFICANCE_RULE_KEY } });
  const rule = parseSignificanceRule(setting?.value);
  const aspects = await prisma.environmentalAspect.findMany({
    select: { id: true, priority: true, effectScore: true, exposure: true, probability: true, legalApplies: true, complaints: true, significant: true },
  });
  const toTrue: string[] = [];
  const toFalse: string[] = [];
  for (const a of aspects) {
    const sig = determineAspectSignificance(a, rule).significant;
    if (sig !== a.significant) (sig ? toTrue : toFalse).push(a.id);
  }
  if (toTrue.length) await prisma.environmentalAspect.updateMany({ where: { id: { in: toTrue } }, data: { significant: true } });
  if (toFalse.length) await prisma.environmentalAspect.updateMany({ where: { id: { in: toFalse } }, data: { significant: false } });
  console.log(`Seed: significantie milieuaspecten bijgewerkt (${toTrue.length} nu significant, ${toFalse.length} niet meer).`);
}

/** Voorbeelddata om de app te verkennen. Niet gebruiken in productie. */
async function seedDemo() {
  console.log("Seed: voorbeelddata…");
  if (await prisma.process.findFirst({ where: { code: "DEMO-BET-01" } })) return;

  const beton = await prisma.discipline.findUniqueOrThrow({ where: { name: "Beton" } });
  const groenlo = await prisma.location.findUniqueOrThrow({ where: { name: "Groenlo" } });
  const qhse = await prisma.user.findFirst({ where: { role: "QHSE" } });
  const mk = await prisma.user.findFirst({ where: { role: "MIDDENKADER" } });
  const fn = async (name: string) => (await prisma.jobFunction.findUniqueOrThrow({ where: { name } })).id;
  const req = async (code: string, clause: string) => {
    const norm = await prisma.norm.findUniqueOrThrow({ where: { code } });
    return (await prisma.normRequirement.findUniqueOrThrow({ where: { normId_clause: { normId: norm.id, clause } } })).id;
  };

  const doc = await prisma.document.create({
    data: {
      title: "Werkinstructie mengen en leveren betonmortel (voorbeeld)",
      documentNumber: "DEMO-WI-001",
      webUrl: "https://example.sharepoint.com/sites/IMS/IMS-documenten/DEMO-WI-001.docx",
      status: "Vrijgegeven",
      version: "1.0",
      ownerName: "QHSE",
      // Laatst herzien ruim 11 maanden geleden: met de standaardtermijn van 12 maanden is de revisie binnenkort.
      revisionDate: new Date(Date.now() - 345 * 86_400_000),
      requirements: { connect: [{ id: await req("ISO 9001", "8.5") }] },
    },
  });

  const process = await prisma.process.create({
    data: {
      code: "DEMO-BET-01",
      name: "Productie en levering betonmortel (voorbeeld)",
      purpose: "Betonmortel volgens specificatie van de klant produceren en tijdig leveren.",
      input: "Order met specificatie",
      output: "Geleverde betonmortel met afleverbon",
      disciplineId: beton.id,
      ownerId: qhse?.id,
      documents: { connect: [{ id: doc.id }] },
      requirements: { connect: [{ id: await req("ISO 9001", "8.5") }, { id: await req("ISO 14001", "8.1") }] },
    },
  });

  const steps: { name: string; raci: ["R" | "A" | "C" | "I", string][] }[] = [
    {
      name: "Order ontvangen en controleren",
      raci: [
        ["R", "Planner"],
        ["A", "Bedrijfsleider"],
        ["I", "Productieleider"],
      ],
    },
    {
      name: "Productie plannen",
      raci: [
        ["R", "Planner"],
        ["A", "Productieleider"],
        ["C", "Uitvoerder"],
      ],
    },
    {
      name: "Mengen volgens recept",
      raci: [
        ["R", "Medewerker productie"],
        ["A", "Productieleider"],
        ["C", "QHSE-coördinator"],
      ],
    },
    {
      name: "Kwaliteitscontrole en vrijgave",
      raci: [
        ["R", "Productieleider"],
        ["A", "Bedrijfsleider"],
        ["I", "QHSE-coördinator"],
      ],
    },
    {
      name: "Leveren en afleverbon",
      raci: [
        ["R", "Uitvoerder"],
        ["A", "Bedrijfsleider"],
        ["I", "Planner"],
      ],
    },
  ];
  for (const [i, s] of steps.entries()) {
    const step = await prisma.processStep.create({ data: { processId: process.id, name: s.name, sortOrder: (i + 1) * 10 } });
    for (const [type, f] of s.raci) await prisma.raciAssignment.create({ data: { stepId: step.id, type, jobFunctionId: await fn(f) } });
    if (i === 2) await prisma.processStep.update({ where: { id: step.id }, data: { documents: { connect: [{ id: doc.id }] } } });
    if (i === 3) await prisma.processStep.update({ where: { id: step.id }, data: { requirements: { connect: [{ id: await req("ISO 9001", "8.6") }] } } });
  }

  await prisma.action.createMany({
    data: [
      {
        title: "Kalibratie weegsysteem menginstallatie inplannen (voorbeeld)",
        source: "AUDIT",
        priority: "HIGH",
        ownerId: mk?.id,
        createdById: qhse?.id,
        deadline: new Date(Date.now() - 5 * 86_400_000),
        disciplineId: beton.id,
        locationId: groenlo.id,
      },
      {
        title: "Werkinstructie mengen actualiseren (voorbeeld)",
        source: "MANUAL",
        priority: "MEDIUM",
        ownerId: qhse?.id,
        createdById: qhse?.id,
        deadline: new Date(Date.now() + 14 * 86_400_000),
        disciplineId: beton.id,
      },
      {
        title: "Toolbox stofbeheersing breker plannen (voorbeeld)",
        source: "RISK",
        priority: "MEDIUM",
        ownerId: mk?.id,
        createdById: qhse?.id,
        deadline: new Date(Date.now() + 30 * 86_400_000),
        status: "IN_PROGRESS",
        locationId: groenlo.id,
      },
    ],
  });
}

/** Voorbeeldrisico's en -kansen (idempotent op titel). */
async function seedDemoRisks() {
  const qhse = await prisma.user.findFirst({ where: { role: "QHSE" } });
  const mk = await prisma.user.findFirst({ where: { role: "MIDDENKADER" } });
  const disc = async (name: string) => (await prisma.discipline.findUniqueOrThrow({ where: { name } })).id;
  const groenlo = await prisma.location.findUniqueOrThrow({ where: { name: "Groenlo" } });
  const process = await prisma.process.findFirst({ where: { code: "DEMO-BET-01" } });
  const req = async (code: string, clause: string) => {
    const norm = await prisma.norm.findUniqueOrThrow({ where: { code } });
    return { id: (await prisma.normRequirement.findUniqueOrThrow({ where: { normId_clause: { normId: norm.id, clause } } })).id };
  };
  const in30 = new Date(Date.now() + 30 * 86_400_000);

  const risks = [
    {
      type: "RISK" as const,
      category: "SAFETY" as const,
      title: "Blootstelling aan kwartsstof bij breken van puin (voorbeeld)",
      cause: "Droog breken en zeven, wind",
      consequence: "Gezondheidsschade medewerkers (silicose), klachten omgeving",
      measures: "Watervernevelaars op breker, cabines met overdruk en filter, FFP3 bij onderhoud",
      likelihoodBefore: 4,
      impactBefore: 5,
      likelihoodAfter: 2,
      impactAfter: 4,
      status: "CONTROLLED" as const,
      ownerId: mk?.id,
      disciplines: { connect: [{ id: await disc("Afval/Transport") }] },
      locationId: groenlo.id,
      reviewDate: in30,
      requirements: [await req("ISO 14001", "6.1.2")],
      processes: [],
    },
    {
      type: "RISK" as const,
      category: "QUALITY" as const,
      title: "Betonsterkte voldoet niet aan specificatie (voorbeeld)",
      cause: "Afwijkend vochtgehalte toeslagmateriaal, fout in recept",
      consequence: "Afkeur, herstelkosten, claim klant",
      measures: "Vochtmeting per partij, receptcontrole, kubusproeven",
      likelihoodBefore: 3,
      impactBefore: 4,
      likelihoodAfter: null,
      impactAfter: null,
      status: "OPEN" as const,
      ownerId: qhse?.id,
      disciplines: { connect: [{ id: await disc("Beton") }] },
      locationId: groenlo.id,
      reviewDate: new Date(Date.now() - 3 * 86_400_000),
      requirements: [await req("ISO 9001", "8.6")],
      processes: process ? [{ id: process.id }] : [],
    },
    {
      type: "RISK" as const,
      category: "STRATEGIC" as const,
      title: "Langdurige uitval menginstallatie (voorbeeld)",
      cause: "Storing besturing, ontbreken reserveonderdelen",
      consequence: "Leveringen niet mogelijk, omzetverlies",
      measures: "Preventief onderhoud, kritische onderdelen op voorraad",
      likelihoodBefore: 2,
      impactBefore: 5,
      likelihoodAfter: 2,
      impactAfter: 3,
      status: "CONTROLLED" as const,
      ownerId: qhse?.id,
      disciplines: { connect: [{ id: await disc("Beton") }] },
      locationId: null,
      reviewDate: in30,
      requirements: [await req("ISO 9001", "6.1")],
      processes: process ? [{ id: process.id }] : [],
    },
    {
      type: "OPPORTUNITY" as const,
      category: "CO2" as const,
      title: "Meer betongranulaat uit eigen recycling in nieuw beton (voorbeeld)",
      cause: "Eigen breekinstallatie, vraag naar circulair beton",
      consequence: "Lagere CO2-uitstoot en grondstofkosten, onderscheidend in aanbestedingen",
      measures: "Proefmengsels, afstemming met klanten en certificatie-instelling",
      likelihoodBefore: 4,
      impactBefore: 4,
      likelihoodAfter: null,
      impactAfter: null,
      status: "OPEN" as const,
      ownerId: qhse?.id,
      disciplines: { connect: [{ id: await disc("Beton") }] },
      locationId: null,
      reviewDate: in30,
      requirements: [await req("ISO 14001", "6.1.1")],
      processes: [],
    },
    {
      type: "OPPORTUNITY" as const,
      category: "CO2" as const,
      title: "Elektrische shovel op het recyclingterrein (voorbeeld)",
      cause: "Vervanging bestaande shovel gepland",
      consequence: "Minder diesel en geluid",
      measures: null,
      likelihoodBefore: 3,
      impactBefore: 3,
      likelihoodAfter: null,
      impactAfter: null,
      status: "OPEN" as const,
      ownerId: mk?.id,
      disciplines: { connect: [{ id: await disc("Afval/Transport") }] },
      locationId: groenlo.id,
      reviewDate: null,
      requirements: [],
      processes: [],
    },
  ];

  for (const { requirements, processes, ...r } of risks) {
    if (await prisma.risk.findFirst({ where: { title: r.title } })) continue;
    const risk = await prisma.risk.create({
      data: { ...r, createdById: qhse?.id, requirements: { connect: requirements }, processes: { connect: processes } },
    });
    if (r.category === "QUALITY") {
      await prisma.action.create({
        data: {
          title: "Vochtmeting toeslagmateriaal per partij invoeren (voorbeeld)",
          source: "RISK",
          riskId: risk.id,
          ownerId: mk?.id,
          createdById: qhse?.id,
          disciplineId: r.disciplines.connect[0].id,
          deadline: in30,
        },
      });
    }
  }
}

/** Voorbeeldaudits met checklist en bevindingen (idempotent op titel). */
async function seedDemoAudits() {
  const marker = "Interne audit ISO 9001 productie beton (voorbeeld)";
  if (await prisma.audit.findFirst({ where: { title: marker } })) return;
  const qhse = await prisma.user.findFirst({ where: { role: "QHSE" } });
  const mk = await prisma.user.findFirst({ where: { role: "MIDDENKADER" } });
  const iso9001 = await prisma.norm.findUniqueOrThrow({ where: { code: "ISO 9001" } });
  const iso14001 = await prisma.norm.findUniqueOrThrow({ where: { code: "ISO 14001" } });
  const beton = await prisma.discipline.findUniqueOrThrow({ where: { name: "Beton" } });
  const groenlo = await prisma.location.findUniqueOrThrow({ where: { name: "Groenlo" } });
  const req = async (normId: string, clause: string) => (await prisma.normRequirement.findUniqueOrThrow({ where: { normId_clause: { normId, clause } } })).id;
  const day = 86_400_000;

  // Afgeronde interne audit met checklist en bevindingen
  const checklist: [string, "CONFORM" | "FINDING" | "NOT_APPLICABLE", string | null][] = [
    ["7.1.5", "FINDING", "Kalibratie weegsysteem verlopen"],
    ["7.5", "CONFORM", "Werkinstructies actueel in SharePoint"],
    ["8.3", "NOT_APPLICABLE", "Geen eigen ontwerp in deze scope"],
    ["8.5", "CONFORM", "Productie volgens recept, afleverbonnen compleet"],
    ["8.6", "FINDING", "Vrijgave niet altijd vastgelegd"],
    ["9.2", "CONFORM", null],
  ];
  const internal = await prisma.audit.create({
    data: {
      type: "INTERNAL",
      title: marker,
      plannedDate: new Date(Date.now() - 30 * day),
      completedDate: new Date(Date.now() - 28 * day),
      auditor: "Test QHSE",
      scope: "Productie en levering betonmortel, Groenlo",
      conclusion: "Systeem werkt in de praktijk; aandacht voor meetmiddelen en vastleggen van vrijgave.",
      status: "COMPLETED",
      locationId: groenlo.id,
      disciplineId: beton.id,
      norms: { connect: [{ id: iso9001.id }] },
      checklist: {
        create: await Promise.all(checklist.map(async ([clause, result, notes]) => ({ requirementId: await req(iso9001.id, clause), result, notes }))),
      },
    },
  });
  const minor = await prisma.auditFinding.create({
    data: {
      auditId: internal.id,
      number: 1,
      classification: "MINOR",
      requirementId: await req(iso9001.id, "7.1.5"),
      description: "Het weegsysteem van de menginstallatie is niet binnen de gestelde termijn gekalibreerd (laatste kalibratie 14 maanden geleden).",
      rootCause: "Kalibratieplanning stond in een persoonlijke agenda; geen overdracht bij vakantie.",
      dueDate: new Date(Date.now() + 30 * day),
    },
  });
  await prisma.action.create({
    data: {
      title: "Kalibratieplanning meetmiddelen centraal vastleggen (voorbeeld)",
      source: "AUDIT",
      findingId: minor.id,
      ownerId: mk?.id,
      createdById: qhse?.id,
      deadline: new Date(Date.now() + 21 * day),
      disciplineId: beton.id,
      locationId: groenlo.id,
      requirements: { connect: [{ id: await req(iso9001.id, "7.1.5") }] },
    },
  });
  await prisma.auditFinding.create({
    data: {
      auditId: internal.id,
      number: 2,
      classification: "OBSERVATION",
      requirementId: await req(iso9001.id, "8.6"),
      description: "Vrijgave van de productie wordt mondeling gegeven; vastleggen op de afleverbon zou de herleidbaarheid verbeteren.",
    },
  });

  // Geplande externe audit en klantaudit
  await prisma.audit.create({
    data: {
      type: "EXTERNAL",
      title: "Controle-audit ISO 9001 en ISO 14001 (voorbeeld)",
      plannedDate: new Date(Date.now() + 45 * day),
      certificationBody: "Certificatie-instelling (voorbeeld)",
      scope: "Alle disciplines, locatie Groenlo",
      status: "PLANNED",
      locationId: groenlo.id,
      norms: { connect: [{ id: iso9001.id }, { id: iso14001.id }] },
      checklist: {
        create: await Promise.all(
          [
            [iso9001.id, "9.3"],
            [iso9001.id, "10.2"],
            [iso14001.id, "6.1.2"],
            [iso14001.id, "9.1.2"],
          ].map(async ([n, c]) => ({ requirementId: await req(n, c) })),
        ),
      },
    },
  });
  await prisma.audit.create({
    data: {
      type: "CUSTOMER",
      title: "Leveranciersaudit door klant (voorbeeld)",
      plannedDate: new Date(Date.now() + 75 * day),
      certificationBody: "Bouwbedrijf (voorbeeld)",
      status: "PLANNED",
      disciplineId: beton.id,
      norms: { connect: [{ id: iso9001.id }] },
    },
  });
}

/** Voorbeeldregister wet- en regelgeving met toetsingen (idempotent op titel). */
async function seedDemoLegal() {
  const marker = "Besluit activiteiten leefomgeving (voorbeeld)";
  if (await prisma.legalRequirement.findFirst({ where: { title: marker } })) return;
  const qhse = await prisma.user.findFirst({ where: { role: "QHSE" } });
  const mk = await prisma.user.findFirst({ where: { role: "MIDDENKADER" } });
  const disc = async (name: string) => (await prisma.discipline.findUniqueOrThrow({ where: { name } })).id;
  const groenlo = await prisma.location.findUniqueOrThrow({ where: { name: "Groenlo" } });
  const iso14001 = await prisma.norm.findUniqueOrThrow({ where: { code: "ISO 14001" } });
  const req = async (clause: string) => ({
    id: (await prisma.normRequirement.findUniqueOrThrow({ where: { normId_clause: { normId: iso14001.id, clause } } })).id,
  });
  const kwarts = await prisma.risk.findFirst({ where: { title: { startsWith: "Blootstelling aan kwartsstof" } } });
  const day = 86_400_000;
  const ago = (d: number) => new Date(new Date(Date.now() - d * day).toISOString().slice(0, 10));
  const ahead = (d: number) => new Date(new Date(Date.now() + d * day).toISOString().slice(0, 10));

  const items = [
    {
      title: marker,
      article: "Opslaan van afvalstoffen (voorbeeld)",
      subject: "Opslag en acceptatie afval",
      description: "Afvalstoffen gescheiden en op een vloeistofdichte vloer opslaan; acceptatie- en verwerkingsbeleid actueel houden.",
      source: "Omgevingsdienst",
      category: "ENVIRONMENT" as const,
      status: "COMPLIANT" as const,
      explanation: "Controle op terrein: opslag conform, AV-beleid geactualiseerd.",
      lastReviewDate: ago(60),
      nextReviewDate: ahead(305),
      ownerId: mk?.id,
      disciplineId: await disc("Afval/Transport"),
      locationId: groenlo.id,
      requirements: [await req("6.1.3")],
      risks: [],
    },
    {
      title: "Arbeidsomstandighedenbesluit (voorbeeld)",
      article: "Grenswaarde respirabel kwartsstof (voorbeeld)",
      subject: "Blootstelling aan stof",
      description: "Blootstelling van medewerkers aan respirabel kwartsstof blijft onder de wettelijke grenswaarde; metingen periodiek herhalen.",
      source: "Nederlandse Arbeidsinspectie",
      category: "HEALTH_SAFETY" as const,
      status: "PARTIAL" as const,
      explanation: "Meting breker: onder grenswaarde, maar meting bij onderhoudswerk ontbreekt.",
      lastReviewDate: ago(40),
      nextReviewDate: ahead(140),
      ownerId: qhse?.id,
      disciplineId: await disc("Afval/Transport"),
      locationId: groenlo.id,
      requirements: [],
      risks: kwarts ? [{ id: kwarts.id }] : [],
    },
    {
      title: "Omgevingsvergunning locatie Groenlo (voorbeeld)",
      article: "Voorschrift geluid (voorbeeld)",
      subject: "Geluid",
      description: "Geluidsniveau op de beoordelingspunten blijft binnen de vergunde waarden, ook in de avondperiode.",
      source: "Gemeente",
      category: "ENVIRONMENT" as const,
      status: "NON_COMPLIANT" as const,
      explanation: "Klacht omwonenden; indicatieve meting in de avond boven de vergunde waarde.",
      lastReviewDate: ago(200),
      nextReviewDate: ago(15),
      ownerId: qhse?.id,
      disciplineId: null,
      locationId: groenlo.id,
      requirements: [await req("6.1.3"), await req("9.1.2")],
      risks: [],
    },
    {
      title: "Energiebesparingsplicht (voorbeeld)",
      article: null,
      subject: "Energie",
      description: "Energiebesparende maatregelen met een terugverdientijd van vijf jaar of minder uitvoeren en rapporteren.",
      source: "Omgevingsdienst",
      category: "ENERGY_CO2" as const,
      status: "NOT_ASSESSED" as const,
      explanation: null,
      lastReviewDate: null,
      nextReviewDate: ahead(20),
      ownerId: qhse?.id,
      disciplineId: null,
      locationId: null,
      requirements: [await req("6.1.3")],
      risks: [],
    },
  ];

  for (const { requirements, risks, ...data } of items) {
    const created = await prisma.legalRequirement.create({
      data: { ...data, createdById: qhse?.id, requirements: { connect: requirements }, risks: { connect: risks } },
    });
    if (data.status !== "NOT_ASSESSED" && data.lastReviewDate) {
      await prisma.complianceAssessment.create({
        data: { legalRequirementId: created.id, date: data.lastReviewDate, status: data.status, explanation: data.explanation, assessedById: qhse?.id },
      });
    }
    if (data.status === "NON_COMPLIANT") {
      await prisma.action.create({
        data: {
          title: "Geluidsmaatregelen avondperiode uitvoeren (voorbeeld)",
          source: "COMPLIANCE",
          priority: "HIGH",
          legalRequirementId: created.id,
          ownerId: mk?.id,
          createdById: qhse?.id,
          deadline: ahead(30),
          locationId: groenlo.id,
        },
      });
    }
  }
}

/** Voorbeeldregister milieuaspecten volgens de MAR-methode (E × B × W, prio H/M/L). Idempotent op activiteit. */
async function seedDemoAspects() {
  if (await prisma.environmentalAspect.findFirst({ where: { activity: { endsWith: "(voorbeeld)" } } })) return;
  const qhse = await prisma.user.findFirst({ where: { role: "QHSE" } });
  const disc = async (name: string) => (await prisma.discipline.findUniqueOrThrow({ where: { name } })).id;
  const groenlo = await prisma.location.findUniqueOrThrow({ where: { name: "Groenlo" } });
  const process = await prisma.process.findFirst({ where: { code: "DEMO-BET-01" } });
  const iso14001 = await prisma.norm.findUniqueOrThrow({ where: { code: "ISO 14001" } });
  const r612 = { id: (await prisma.normRequirement.findUniqueOrThrow({ where: { normId_clause: { normId: iso14001.id, clause: "6.1.2" } } })).id };
  const geluid = await prisma.legalRequirement.findFirst({ where: { title: { startsWith: "Omgevingsvergunning locatie Groenlo" } } });
  const kwarts = await prisma.risk.findFirst({ where: { title: { startsWith: "Blootstelling aan kwartsstof" } } });

  const items: {
    bu: string;
    discipline: string;
    activity: string;
    theme: string;
    aspect: string;
    impact: string;
    controls: string | null;
    e: number;
    b: number;
    w: number;
    prio: "HIGH" | "MEDIUM" | "LOW";
    opportunity?: boolean;
    context: string;
    legal?: boolean;
    links?: { legal?: boolean; risk?: boolean; process?: boolean };
  }[] = [
    {
      bu: "Afval & Recycling",
      discipline: "Afval/Transport",
      activity: "Breken van puin (voorbeeld)",
      theme: "Stof",
      aspect: "Stofemissie bij breken",
      impact: "hinder, verspreiding",
      controls: "Watervernevelaars, snelheid op terrein beperkt",
      e: 3,
      b: 6,
      w: 3,
      prio: "MEDIUM",
      context: "Wet- en regelgeving, compliance en NIS2",
      legal: true,
      links: { risk: true },
    },
    {
      bu: "Afval & Recycling",
      discipline: "Afval/Transport",
      activity: "Breken van puin (voorbeeld)",
      theme: "Geluid",
      aspect: "Geluid van breker en shovels",
      impact: "hinder",
      controls: "Werktijden beperkt tot dagperiode",
      e: 3,
      b: 6,
      w: 1,
      prio: "LOW",
      context: "Wet- en regelgeving, compliance en NIS2",
      legal: true,
      links: { legal: true },
    },
    {
      bu: "Beton",
      discipline: "Beton",
      activity: "Mengen betonmortel (voorbeeld)",
      theme: "Energie",
      aspect: "Elektriciteitsverbruik menginstallatie",
      impact: "uitputting, verandering klimaat",
      controls: null,
      e: 3,
      b: 6,
      w: 1,
      prio: "HIGH",
      context: "Energie, CO₂ en elektrificatie",
      links: { process: true },
    },
    {
      bu: "Beton",
      discipline: "Beton",
      activity: "Reinigen truckmixers (voorbeeld)",
      theme: "Water",
      aspect: "Lozing spoelwater met cementresten",
      impact: "waterverontreiniging",
      controls: "Bezinkbassin, hergebruik spoelwater",
      e: 7,
      b: 6,
      w: 0.5,
      prio: "LOW",
      context: "Wet- en regelgeving, compliance en NIS2",
      legal: true,
      links: { process: true },
    },
    {
      bu: "Infra",
      discipline: "Infra",
      activity: "Tanken materieel (voorbeeld)",
      theme: "Bodem",
      aspect: "Morsen van diesel",
      impact: "bodemverontreiniging",
      controls: "Vloeistofdichte tankplaats, absorptiemiddel aanwezig",
      e: 7,
      b: 3,
      w: 0.5,
      prio: "LOW",
      context: "Wet- en regelgeving, compliance en NIS2",
    },
    {
      bu: "Infra",
      discipline: "Infra",
      activity: "Vrachtverkeer en machines (voorbeeld)",
      theme: "Energie",
      aspect: "Elektrisch materieel inzetten",
      impact: "minder uitstoot",
      controls: null,
      e: 7,
      b: 6,
      w: 1,
      prio: "MEDIUM",
      opportunity: true,
      context: "Energie, CO₂ en elektrificatie",
    },
  ];

  for (const it of items) {
    const legalLinked = !!(it.links?.legal && geluid);
    await prisma.environmentalAspect.create({
      data: {
        businessUnit: it.bu,
        locationText: "Groenlo",
        activity: it.activity,
        theme: it.theme,
        aspect: it.aspect,
        aspectType:
          it.theme === "Energie" ? "ENERGY" : it.theme === "Geluid" ? "NOISE" : it.theme === "Water" ? "WATER" : it.theme === "Bodem" ? "SOIL" : "AIR",
        impact: it.impact,
        controls: it.controls,
        contextFactor: it.context,
        effectScore: it.e,
        exposure: it.b,
        probability: it.w,
        priority: it.prio,
        opportunity: !!it.opportunity,
        legalApplies: !!it.legal,
        co2Relevant: it.theme === "Energie",
        significant: it.prio !== "LOW",
        ownerText: `Manager ${it.bu}`,
        origin: "Voorbeeld",
        createdById: qhse?.id,
        disciplineId: await disc(it.discipline),
        locationId: groenlo.id,
        reviewDate: new Date(Date.now() + 180 * 86_400_000),
        requirements: { connect: [r612] },
        legalRequirements: legalLinked ? { connect: [{ id: geluid!.id }] } : undefined,
        risks: it.links?.risk && kwarts ? { connect: [{ id: kwarts.id }] } : undefined,
        processes: it.links?.process && process ? { connect: [{ id: process.id }] } : undefined,
      },
    });
  }
}

/**
 * Voorbeelddata CO2. LET OP: de emissiefactoren hieronder zijn VOORBEELDWAARDEN om de app te verkennen,
 * niet de officiële actuele lijst. Vervang ze door de waarden van CO2emissiefactoren.nl.
 */
async function seedDemoCo2() {
  // Omrekening naar GJ voor de energiebalans (ook VOORBEELDWAARDEN); alleen waar nog niets is ingevuld.
  const demoGj: [string, number][] = [
    ["Diesel (B7)", 0.0359],
    ["Elektriciteit (grijs)", 0.0036],
    ["Aardgas", 0.0317],
    ["Zakelijke km privéauto", 0.0023],
  ];
  for (const [name, energyPerUnit] of demoGj) await prisma.energyCarrier.updateMany({ where: { name, energyPerUnit: null }, data: { energyPerUnit } });
  if (await prisma.energyConsumption.findFirst({ where: { description: { endsWith: "(voorbeeld)" } } })) return;
  const qhse = await prisma.user.findFirst({ where: { role: "QHSE" } });
  const mk = await prisma.user.findFirst({ where: { role: "MIDDENKADER" } });
  const carrier = async (name: string) => prisma.energyCarrier.findUniqueOrThrow({ where: { name } });
  const disc = async (name: string) => (await prisma.discipline.findUniqueOrThrow({ where: { name } })).id;
  const groenlo = await prisma.location.findUniqueOrThrow({ where: { name: "Groenlo" } });
  const diesel = await carrier("Diesel (B7)");
  const stroom = await carrier("Elektriciteit (grijs)");
  const gas = await carrier("Aardgas");
  const km = await carrier("Zakelijke km privéauto");
  const DEMO = "VOORBEELDWAARDE — vervangen door de actuele lijst van CO2emissiefactoren.nl";
  const factors: [string, number][] = [
    [diesel.id, 3.262],
    [stroom.id, 0.45],
    [gas.id, 2.085],
    [km.id, 0.195],
  ];
  for (const [carrierId, factor] of factors) {
    await prisma.emissionFactor.upsert({
      where: { carrierId_validFrom: { carrierId, validFrom: new Date(Date.UTC(2020, 0, 1)) } },
      update: {},
      create: { carrierId, factor, validFrom: new Date(Date.UTC(2020, 0, 1)), source: DEMO },
    });
  }

  const shovel = await prisma.equipment.create({
    data: {
      name: "Shovel (voorbeeld)",
      code: "DEMO-SH-01",
      type: "shovel",
      defaultCarrierId: diesel.id,
      disciplineId: await disc("Afval/Transport"),
      locationId: groenlo.id,
    },
  });
  const mixer = await prisma.equipment.create({
    data: {
      name: "Truckmixer (voorbeeld)",
      code: "DEMO-TM-01",
      type: "truckmixer",
      defaultCarrierId: diesel.id,
      disciplineId: await disc("Beton"),
      locationId: groenlo.id,
    },
  });
  const plant = await prisma.equipment.create({
    data: {
      name: "Menginstallatie (voorbeeld)",
      code: "DEMO-MI-01",
      type: "installatie",
      defaultCarrierId: stroom.id,
      disciplineId: await disc("Beton"),
      locationId: groenlo.id,
    },
  });

  // Maandelijks verbruik 2024 t/m de vorige maand; licht dalende trend voor diesel.
  const now = new Date();
  const rows: Parameters<typeof prisma.energyConsumption.create>[0]["data"][] = [];
  for (let y = 2024; y <= now.getUTCFullYear(); y++) {
    for (let m = 0; m < 12; m++) {
      if (y === now.getUTCFullYear() && m >= now.getUTCMonth()) break;
      const start = new Date(Date.UTC(y, m, 1));
      const end = new Date(Date.UTC(y, m + 1, 0));
      const trend = 1 - (y - 2024) * 0.06;
      const winter = [0, 1, 2, 10, 11].includes(m) ? 1 : 0.25;
      const base = { periodStart: start, periodEnd: end, locationId: groenlo.id, createdById: qhse?.id };
      rows.push({
        ...base,
        carrierId: diesel.id,
        quantity: Math.round(2400 * trend),
        equipmentId: shovel.id,
        disciplineId: shovel.disciplineId,
        description: "Tankpas shovel (voorbeeld)",
      });
      rows.push({
        ...base,
        carrierId: diesel.id,
        quantity: Math.round(3100 * trend),
        equipmentId: mixer.id,
        disciplineId: mixer.disciplineId,
        description: "Tankpas truckmixer (voorbeeld)",
      });
      rows.push({
        ...base,
        carrierId: stroom.id,
        quantity: Math.round(18000 * (1 - (y - 2024) * 0.03)),
        equipmentId: plant.id,
        disciplineId: plant.disciplineId,
        description: "Energienota (voorbeeld)",
      });
      rows.push({ ...base, carrierId: gas.id, quantity: Math.round(900 * winter), description: "Gasnota kantoor (voorbeeld)" });
      rows.push({ ...base, carrierId: km.id, quantity: 1500, createdById: mk?.id, description: "Declaraties (voorbeeld)" });
    }
  }
  for (const data of rows) await prisma.energyConsumption.create({ data });

  const target = await prisma.reductionTarget.create({
    data: {
      title: "Scope 1: −25 % in 2030 t.o.v. 2024 (voorbeeld)",
      scope: 1,
      baseYear: 2024,
      targetYear: 2030,
      reductionPct: 25,
      description: "Vooral door minder en schonere diesel.",
    },
  });
  await prisma.reductionTarget.create({
    data: { title: "Totale uitstoot: −15 % in 2028 t.o.v. 2024 (voorbeeld)", baseYear: 2024, targetYear: 2028, reductionPct: 15 },
  });
  await prisma.action.createMany({
    data: [
      {
        title: "Shovel vervangen door elektrische shovel (voorbeeld)",
        source: "CO2_REDUCTION",
        reductionTargetId: target.id,
        expectedReductionKg: 60000,
        ownerId: mk?.id,
        createdById: qhse?.id,
        deadline: new Date(Date.UTC(now.getUTCFullYear() + 1, 5, 30)),
      },
      {
        title: "Training Het Nieuwe Rijden voor chauffeurs (voorbeeld)",
        source: "CO2_REDUCTION",
        reductionTargetId: target.id,
        expectedReductionKg: 8000,
        ownerId: qhse?.id,
        createdById: qhse?.id,
        status: "IN_PROGRESS",
      },
    ],
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
