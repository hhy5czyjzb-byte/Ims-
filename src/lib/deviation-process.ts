/**
 * Het proces "Afwijkingen en corrigerende maatregelen" (procedure registratie van afwijkingen), zoals het in het IMS werkt.
 * De seed zet het één keer in de module Processen (marker = id van het proces in AppSetting); daarna beheert QHSE het
 * daar zelf (stappen, termijnen, RACI). Meldingen en auditbevindingen verwijzen ernaar als "Werkwijze en termijnen".
 */
export const DEVIATION_PROCESS_KEY = "processes.deviation.id";

type Raci = { type: "R" | "A" | "C" | "I"; fn: string; note?: string };
export type ProcessStepSeed = {
  /** Vaste sleutel binnen het proces (voor de overgangen). */
  key: string;
  name: string;
  type: "ACTIVITY" | "DECISION" | "END";
  /** Naam van deze stap in de eerste opzet (8 stappen): die stap wordt hernoemd en behoudt omschrijving en termijn. */
  previousName?: string;
  /** Bij een gesplitste stap: omschrijving, termijn en scherm wél vervangen. */
  replaceText?: boolean;
  description: string;
  term: string;
  imsLink: string;
  raci: Raci[];
  next: { to: string; label?: string }[];
};

const LEIDINGGEVENDE = "Leidinggevende";
const QHSE = "QHSE-coördinator";
const DIRECTEUR = "Directeur";
const AUDITOR = "Interne auditor";
const IEDEREEN = "Iedereen";
const ACTIEHOUDER = "Actiehouder";
const MELDER = "Melder";
const DIRECTIE = "Directie";
const PROCESEIGENAREN = "Proceseigenaren";
const BETROKKENEN = "Betrokkenen";

/** Rollen (functies) die het proces gebruikt; worden aangemaakt als ze nog niet bestaan. */
export const DEVIATION_FUNCTIONS = [LEIDINGGEVENDE, QHSE, DIRECTEUR, AUDITOR, IEDEREEN, ACTIEHOUDER, MELDER, DIRECTIE, PROCESEIGENAREN, BETROKKENEN];

/** Versie van de opzet met schema (beslispunten en overgangen); ophogen = de seed past het bestaande proces één keer aan. */
export const DEVIATION_FLOW_VERSION = "2";
export const DEVIATION_FLOW_KEY = "processes.deviation.flow";

export const DEVIATION_PROCESS = {
  name: "Afwijkingen en corrigerende maatregelen",
  purpose:
    "Afwijkingen, klachten, incidenten en auditbevindingen snel oplossen, de oorzaak wegnemen en aantonen dat de maatregel werkt, zodat het niet opnieuw gebeurt (ISO 9001 en ISO 14001 §10.2, VCA**).",
  description: [
    "Geldt voor alle bedrijfsonderdelen, vestigingen en projecten. In het IMS staan meldingen (afwijkingen/NC, klachten, ongevallen, bijna-ongevallen, onveilige situaties, milieu-incidenten, schade en verbetervoorstellen) onder Meldingen en bevindingen uit interne en externe audits onder Audits. Alle maatregelen staan in de Actielijst.",
    "Classificatie: een auditbevinding is major, minor of observatie. Bij een melding bepaalt de ernst de termijnen: ernst Hoog of Ernstig = termijnen van een major, Laag of Middel = termijnen van een minor, verbetervoorstel = observatie. De termijnen staan per stap; stem ze af met de certificerende instelling.",
  ].join("\n\n"),
  input: "Melding, klacht, incident, inspectie of auditbevinding",
  output: "Afgesloten afwijking met werkende maatregel; cijfers en trends voor de directiebeoordeling",
};

/**
 * Stappen met RACI en overgangen (opzet 2: met beslispunten "Terecht?" en "Effectief?", zijtak externe melding en
 * terugloop naar de oorzaakanalyse).
 */
export const DEVIATION_STEPS: ProcessStepSeed[] = [
  {
    key: "melden",
    name: "Melden",
    type: "ACTIVITY",
    previousName: "Melden",
    description:
      "Wie een afwijking, klacht, (bijna-)ongeval of onveilige situatie ziet, meldt die direct in het IMS (Meldingen → Melding doen). Wie geen toegang heeft, meldt bij de leidinggevende, die de melding invoert. Bij een audit legt de auditor de bevinding vast bij de audit, met de normeis en het bewijs.",
    term: "Direct, dezelfde dag",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: IEDEREEN, note: "via de leidinggevende als er geen toegang is" },
      { type: "R", fn: AUDITOR, note: "bij een audit" },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "I", fn: QHSE },
    ],
    next: [{ to: "registreren" }],
  },
  {
    key: "registreren",
    name: "Registreren en beoordelen",
    type: "ACTIVITY",
    previousName: "Registreren en classificeren",
    description:
      "QHSE beoordeelt de nieuwe melding: is hij terecht (anders afwijzen met toelichting), kloppen soort en ernst, en wie wordt behandelaar (proceseigenaar)? Daarna 'In behandeling nemen'. Het nummer (M-001) geeft het IMS zelf. Een auditbevinding krijgt bij het vastleggen een classificatie (major, minor, observatie) en een datum 'Afhandelen vóór'.",
    term: "Binnen 2 werkdagen na de melding",
    imsLink: "/meldingen?status=NEW",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "C", fn: LEIDINGGEVENDE },
      { type: "I", fn: DIRECTEUR, note: "bij ernst Hoog of Ernstig" },
    ],
    next: [{ to: "terecht" }, { to: "extern", label: "Meldplicht" }],
  },
  {
    key: "extern",
    name: "Externe melding (Arbeidsinspectie / bevoegd gezag)",
    type: "ACTIVITY",
    description:
      "Alleen bij een meldplicht. Een ernstig arbeidsongeval meldt de directeur direct bij de Nederlandse Arbeidsinspectie (Arbowet art. 9); een ongewoon voorval met gevolgen voor het milieu bij het bevoegd gezag (Omgevingswet). Zet bij de melding het vinkje 'meldplichtig' en de datum waarop is gemeld.",
    term: "Direct, dezelfde dag (alleen bij meldplicht)",
    imsLink: "/meldingen?meldplichtig=ja",
    raci: [
      { type: "R", fn: DIRECTEUR },
      { type: "A", fn: DIRECTEUR },
      { type: "C", fn: QHSE },
      { type: "I", fn: LEIDINGGEVENDE },
    ],
    next: [{ to: "terecht" }],
  },
  {
    key: "terecht",
    name: "Terecht?",
    type: "DECISION",
    description: "Is de melding terecht en geen dubbele melding? Ja: verder met de directe correctie. Nee: afwijzen met een toelichting.",
    term: "Binnen 2 werkdagen na de melding (samen met registreren)",
    imsLink: "/meldingen?status=NEW",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
    ],
    next: [
      { to: "correctie", label: "Ja" },
      { to: "afwijzen", label: "Nee" },
    ],
  },
  {
    key: "afwijzen",
    name: "Afwijzen, melder informeren",
    type: "END",
    description: "QHSE wijst de melding af met een toelichting ('Afwijzen (niet terecht of dubbel)') en laat de melder weten waarom.",
    term: "Binnen 2 werkdagen na de melding",
    imsLink: "/meldingen?status=REJECTED",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "I", fn: MELDER },
    ],
    next: [],
  },
  {
    key: "correctie",
    name: "Directe correctie",
    type: "ACTIVITY",
    previousName: "Directe correctie",
    description:
      "De behandelaar heft het probleem zo snel mogelijk op en legt dat vast bij 'Directe maatregel / correctie' of als actie van de soort 'Correctie (direct oplossen)'. Bij direct gevaar wordt het werk stilgelegd tot de situatie veilig is.",
    term: "Major / ernst Hoog of Ernstig: direct; bij gevaar werk stilleggen\nMinor / ernst Laag of Middel: binnen 2 weken\nObservatie: niet verplicht",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "C", fn: QHSE },
      { type: "I", fn: MELDER },
    ],
    next: [{ to: "oorzaak" }],
  },
  {
    key: "oorzaak",
    name: "Oorzaakanalyse",
    type: "ACTIVITY",
    previousName: "Oorzaakanalyse",
    description:
      "De behandelaar zoekt met de betrokkenen de grondoorzaak, bijvoorbeeld met 5× waarom of een visgraatdiagram, en legt die vast met methode en oorzaakcategorie. Kijk ook of hetzelfde elders kan voorkomen en zet dat erbij. Zonder oorzaakanalyse kan een melding of een major/minor niet worden afgesloten.",
    term: "Major / ernst Hoog of Ernstig: binnen 2 weken\nMinor / ernst Laag of Middel: binnen 4 weken\nObservatie: beoordelen of actie zinvol is",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "C", fn: BETROKKENEN },
      { type: "C", fn: QHSE, note: "begeleidt" },
    ],
    next: [{ to: "plan" }],
  },
  {
    key: "plan",
    name: "Plan van aanpak",
    type: "ACTIVITY",
    previousName: "Plan van aanpak",
    description:
      "Per oorzaak een actie 'Corrigerende maatregel (oorzaak wegnemen)' met een eigenaar (actiehouder) en een deadline volgens de termijn van de stap Uitvoeren. Volg de arbeidshygiënische strategie: eerst de bron, dan collectieve, dan individuele maatregelen en als laatste persoonlijke beschermingsmiddelen. Verandert een proces, werkplek of middel, beoordeel dan eerst of er nieuwe gevaren ontstaan en pas zo nodig de RI&E aan. Bij een major keurt de directie het plan goed; QHSE legt dat vast in de toelichting (wie en wanneer).",
    term: "Samen met de oorzaakanalyse:\nMajor / ernst Hoog of Ernstig: binnen 2 weken\nMinor / ernst Laag of Middel: binnen 4 weken",
    imsLink: "/acties",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE },
      { type: "A", fn: DIRECTEUR, note: "goedkeuring bij een major; anders de leidinggevende" },
      { type: "C", fn: QHSE },
    ],
    next: [{ to: "uitvoeren" }],
  },
  {
    key: "uitvoeren",
    name: "Uitvoeren",
    type: "ACTIVITY",
    previousName: "Uitvoeren",
    description:
      "De actiehouder voert de maatregel uit, zet de actie op 'Gereed' en beschrijft het resultaat. Bewijs (aangepaste procedure, presentielijst, foto's) komt in SharePoint, met een link in de actie. Lukt de deadline niet, dan meldt de actiehouder dat vooraf bij QHSE: nieuwe datum in de actie en de reden in de toelichting (bij een major met goedkeuring van de directie).",
    term: "Major / ernst Hoog of Ernstig: binnen 3 maanden\nMinor / ernst Laag of Middel: binnen 6 maanden, uiterlijk vóór de volgende audit\nObservatie: naar keuze",
    imsLink: "/acties",
    raci: [
      { type: "R", fn: ACTIEHOUDER },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "I", fn: QHSE },
    ],
    next: [{ to: "effectiviteit" }],
  },
  {
    key: "effectiviteit",
    name: "Effectiviteit controleren",
    type: "ACTIVITY",
    previousName: "Effectiviteit controleren",
    description:
      "QHSE controleert na de afgesproken periode of de afwijking niet meer voorkomt (vervolgaudit, inspectie of steekproef) en legt de uitkomst vast: bij de melding 'Effectief ja/nee' met toelichting en datum, bij een actie 'Controle op effectiviteit'. Werkt de maatregel niet, dan terug naar de oorzaakanalyse.",
    term: "Major / ernst Hoog of Ernstig: binnen 3 maanden na uitvoering of bij de vervolgaudit\nMinor / ernst Laag of Middel: bij de volgende audit of inspectie\nObservatie: niet verplicht",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "C", fn: LEIDINGGEVENDE },
    ],
    next: [{ to: "effectief" }],
  },
  {
    key: "effectief",
    name: "Effectief?",
    type: "DECISION",
    description: "Werkt de maatregel? Ja: risico's en IMS bijwerken. Nee: terug naar de oorzaakanalyse.",
    term: "Bij de effectiviteitscontrole",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
    ],
    next: [
      { to: "bijwerken", label: "Ja" },
      { to: "oorzaak", label: "Nee" },
    ],
  },
  {
    key: "bijwerken",
    name: "Risico's en IMS bijwerken",
    type: "ACTIVITY",
    description:
      "QHSE beoordeelt of risico's en kansen, de RI&E, procedures of werkinstructies moeten worden bijgewerkt (ISO 9001 §10.2.1 e en f) en deelt de lessen, bijvoorbeeld in een toolbox. Zet in de toelichting van de melding wat er is aangepast.",
    term: "Major / ernst Hoog of Ernstig: binnen 2 weken na de positieve controle\nMinor / ernst Laag of Middel: binnen 4 weken\nObservatie: naar keuze",
    imsLink: "/risicos",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "C", fn: PROCESEIGENAREN },
      { type: "I", fn: LEIDINGGEVENDE },
    ],
    next: [{ to: "afsluiten" }],
  },
  {
    key: "afsluiten",
    name: "Afsluiten en terugkoppelen aan melder",
    type: "ACTIVITY",
    previousName: "Afsluiten en rapporteren",
    replaceText: true,
    description:
      "QHSE sluit de melding af ('Melding afsluiten') of handelt de auditbevinding af en laat de melder weten wat er met de melding is gedaan. Het IMS staat afsluiten pas toe als alle acties gereed of vervallen zijn en oorzaak en effectiviteit zijn vastgelegd (bij een major/minor: minstens één corrigerende maatregel). Wie en wanneer staat in de historie.",
    term: "Direct na een positieve effectiviteitscontrole",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "I", fn: MELDER },
    ],
    next: [{ to: "rapporteren" }],
  },
  {
    key: "rapporteren",
    name: "Rapporteren (kwartaal + directiebeoordeling)",
    type: "END",
    description:
      "QHSE volgt verlopen termijnen via het dashboard en de Actielijst (filter 'te laat') en rapporteert elk kwartaal aan de directie: aantallen, verlopen termijnen, effectiviteit en trends. De cijfers komen jaarlijks in de directiebeoordeling.",
    term: "Elk kwartaal en jaarlijks in de directiebeoordeling",
    imsLink: "/directiebeoordeling",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: DIRECTEUR },
      { type: "I", fn: DIRECTIE },
    ],
    next: [],
  },
];

/** Normeisen die het proces afdekt (norm-code + paragraaf; alleen als ze bestaan). */
export const DEVIATION_REQUIREMENTS: [string, string][] = [
  ["ISO 9001", "10.2"],
  ["ISO 14001", "10.2"],
];
