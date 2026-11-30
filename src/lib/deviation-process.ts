/**
 * Het proces "Afwijkingen en corrigerende maatregelen" (procedure registratie van afwijkingen), zoals het in het IMS werkt.
 * De seed zet het één keer in de module Processen (marker = id van het proces in AppSetting); daarna beheert QHSE het
 * daar zelf (stappen, termijnen, RACI). Meldingen en auditbevindingen verwijzen ernaar als "Werkwijze en termijnen".
 */
export const DEVIATION_PROCESS_KEY = "processes.deviation.id";

type Raci = { type: "R" | "A" | "C" | "I"; fn: string; note?: string };
export type ProcessStepSeed = { name: string; description: string; term: string; imsLink: string; raci: Raci[] };

const LEIDINGGEVENDE = "Leidinggevende";
const QHSE = "QHSE-coördinator";
const DIRECTEUR = "Directeur";
const AUDITOR = "Interne auditor";

/** Functies die het proces gebruikt (worden aangemaakt als ze nog niet bestaan). */
export const DEVIATION_FUNCTIONS = [LEIDINGGEVENDE, QHSE, DIRECTEUR, AUDITOR];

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

export const DEVIATION_STEPS: ProcessStepSeed[] = [
  {
    name: "Melden",
    description:
      "Wie een afwijking, klacht, (bijna-)ongeval of onveilige situatie ziet, meldt die direct in het IMS (Meldingen → Melding doen). Wie geen toegang heeft, meldt bij de leidinggevende, die de melding invoert. Bij een audit legt de auditor de bevinding vast bij de audit, met de normeis en het bewijs.",
    term: "Direct, dezelfde dag",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE, note: "of de medewerker zelf" },
      { type: "R", fn: AUDITOR, note: "bij een audit" },
      { type: "I", fn: QHSE },
    ],
  },
  {
    name: "Registreren en classificeren",
    description:
      "QHSE beoordeelt de nieuwe melding: is hij terecht (anders afwijzen met toelichting), kloppen soort en ernst, en wie wordt behandelaar (proceseigenaar)? Daarna 'In behandeling nemen'. Het nummer (M-001) geeft het IMS zelf. Een auditbevinding krijgt bij het vastleggen een classificatie (major, minor, observatie) en een datum 'Afhandelen vóór'.",
    term: "Binnen 2 werkdagen na de melding",
    imsLink: "/meldingen?status=NEW",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "I", fn: LEIDINGGEVENDE, note: "wordt behandelaar" },
    ],
  },
  {
    name: "Directe correctie",
    description:
      "De behandelaar heft het probleem zo snel mogelijk op en legt dat vast bij 'Directe maatregel / correctie' of als actie van de soort 'Correctie (direct oplossen)'. Bij direct gevaar wordt het werk stilgelegd tot de situatie veilig is.",
    term: "Major / ernst Hoog of Ernstig: direct; bij gevaar werk stilleggen\nMinor / ernst Laag of Middel: binnen 2 weken\nObservatie: niet verplicht",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "I", fn: QHSE },
    ],
  },
  {
    name: "Oorzaakanalyse",
    description:
      "De behandelaar zoekt met de betrokkenen de grondoorzaak, bijvoorbeeld met 5× waarom of een visgraatdiagram, en legt die vast met methode en oorzaakcategorie. Kijk ook of hetzelfde elders kan voorkomen en zet dat erbij. Zonder oorzaakanalyse kan een melding of een major/minor niet worden afgesloten.",
    term: "Major / ernst Hoog of Ernstig: binnen 2 weken\nMinor / ernst Laag of Middel: binnen 4 weken\nObservatie: beoordelen of actie zinvol is",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "C", fn: QHSE, note: "begeleidt" },
    ],
  },
  {
    name: "Plan van aanpak",
    description:
      "Per oorzaak een actie 'Corrigerende maatregel (oorzaak wegnemen)' met een eigenaar (actiehouder) en een deadline volgens de termijn van stap 6. Volg de arbeidshygiënische strategie: eerst de bron, dan collectieve, dan individuele maatregelen en als laatste persoonlijke beschermingsmiddelen. Verandert een proces, werkplek of middel, beoordeel dan eerst of er nieuwe gevaren ontstaan en pas zo nodig de RI&E aan. Bij een major keurt de directie het plan goed; QHSE legt dat vast in de toelichting (wie en wanneer).",
    term: "Samen met de oorzaakanalyse:\nMajor / ernst Hoog of Ernstig: binnen 2 weken\nMinor / ernst Laag of Middel: binnen 4 weken",
    imsLink: "/acties",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE },
      { type: "A", fn: DIRECTEUR, note: "goedkeuring bij een major; anders de leidinggevende" },
      { type: "C", fn: QHSE },
    ],
  },
  {
    name: "Uitvoeren",
    description:
      "De actiehouder voert de maatregel uit, zet de actie op 'Gereed' en beschrijft het resultaat. Bewijs (aangepaste procedure, presentielijst, foto's) komt in SharePoint, met een link in de actie. Lukt de deadline niet, dan meldt de actiehouder dat vooraf bij QHSE: nieuwe datum in de actie en de reden in de toelichting (bij een major met goedkeuring van de directie).",
    term: "Major / ernst Hoog of Ernstig: binnen 3 maanden\nMinor / ernst Laag of Middel: binnen 6 maanden, uiterlijk vóór de volgende audit\nObservatie: naar keuze",
    imsLink: "/acties",
    raci: [
      { type: "R", fn: LEIDINGGEVENDE, note: "of de aangewezen actiehouder" },
      { type: "A", fn: LEIDINGGEVENDE },
      { type: "I", fn: QHSE },
    ],
  },
  {
    name: "Effectiviteit controleren",
    description:
      "QHSE controleert na de afgesproken periode of de afwijking niet meer voorkomt (vervolgaudit, inspectie of steekproef) en legt de uitkomst vast: bij de melding 'Effectief ja/nee' met toelichting en datum, bij een actie 'Controle op effectiviteit'. Werkt de maatregel niet, dan terug naar stap 4.",
    term: "Major / ernst Hoog of Ernstig: binnen 3 maanden na uitvoering of bij de vervolgaudit\nMinor / ernst Laag of Middel: bij de volgende audit of inspectie\nObservatie: niet verplicht",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "C", fn: LEIDINGGEVENDE },
    ],
  },
  {
    name: "Afsluiten en rapporteren",
    description:
      "QHSE sluit de melding af ('Melding afsluiten') of handelt de auditbevinding af. Het IMS staat dat pas toe als alle acties gereed of vervallen zijn en oorzaak en effectiviteit zijn vastgelegd (bij een major/minor: minstens één corrigerende maatregel). Wie en wanneer staat in de historie. QHSE volgt verlopen termijnen via het dashboard en de Actielijst (filter 'te laat') en rapporteert elk kwartaal aan de directie; de cijfers komen jaarlijks in de directiebeoordeling.",
    term: "Direct na een positieve effectiviteitscontrole\nRapportage: elk kwartaal en jaarlijks in de directiebeoordeling",
    imsLink: "/meldingen",
    raci: [
      { type: "R", fn: QHSE },
      { type: "A", fn: QHSE },
      { type: "I", fn: DIRECTEUR, note: "kwartaalrapportage en directiebeoordeling" },
    ],
  },
];

/** Normeisen die het proces afdekt (norm-code + paragraaf; alleen als ze bestaan). */
export const DEVIATION_REQUIREMENTS: [string, string][] = [
  ["ISO 9001", "10.2"],
  ["ISO 14001", "10.2"],
];
