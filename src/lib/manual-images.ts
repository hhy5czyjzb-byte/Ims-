/**
 * Screenshots in de handleiding, per onderdeel (sleutel = `defaultSectionKey(hoofdstuk, titel)`). De bestanden staan in
 * `public/handleiding` en worden gemaakt met `scripts/handleiding/screenshots.cjs` op een database met alleen verzonnen
 * voorbeeldgegevens. De rode kaders met een nummer horen bij de nummers in het bijschrift. `manual.test.ts` controleert
 * dat elk bestand bestaat en elke sleutel bij een onderdeel hoort.
 */

export type ManualImage = { src: string; alt: string; caption: string };

const img = (name: string, alt: string, caption: string): ManualImage => ({ src: `/handleiding/${name}.jpg`, alt, caption });

export const MANUAL_IMAGES: Record<string, ManualImage[]> = {
  "start:wat-is-het-ims": [
    img(
      "dashboard",
      "Het dashboard met het menu links en de tegels met de stand van zaken",
      "Het dashboard: links het menu, rechts de stand van zaken. (1) Mijn werk: alles wat bij jou ligt. (2) Zoeken door de hele app.",
    ),
  ],
  "werken:menu-en-navigeren": [
    img(
      "knoppen-pagina",
      "Bovenkant van een pagina met terugknop, knoppen en tabbladen",
      "Bovenaan elke pagina: (1) terug naar de vorige pagina, (2) uitdraaien als PDF, Excel of Word, (3) tabbladen van het onderdeel.",
    ),
  ],
  "werken:filteren": [
    img(
      "filters",
      "Filters boven de actielijst",
      "Filters boven een lijst: (1) een keuzelijst met vinkjes, waarin je meerdere waarden kunt kiezen; (2) Filteren toont het resultaat.",
    ),
  ],
  "mijn-werk:mijn-werk": [
    img("mijn-werk", "De pagina Mijn werk met tegels en het blok Eerst doen", "Mijn werk: bovenaan de tegels, daaronder Eerst doen (te laat en deze week)."),
  ],
  "normen:normen-en-dekking": [
    img("normen", "Normenbeheer met de dekking per norm", "Normen en dekking: per norm het aandeel eisen met minstens één bewijsstuk."),
  ],
  "normen:normmatrix-en-audit-ready-score": [
    img("audit-ready", "De audit-ready-score per norm", "Audit-ready-score: per norm bewijs, toetsing in de cyclus en open bevindingen, met advies."),
  ],
  "processen:zo-pas-je-een-proces-aan-qhse": [
    img(
      "proces",
      "Een proces met de beschrijving en het processchema",
      "Een proces met doel, input en output en het processchema. (1) Bewerken: alleen voor QHSE.",
    ),
  ],
  "documenten:waarom-en-hoe": [img("documenten", "Documentbeheer", "Documentbeheer: de documenten met revisiedatum en koppelingen.")],
  "risicos:wat-en-wanneer": [
    img(
      "risicos",
      "Het risico- en kansenregister met grafieken en filters",
      "Het register: niveau vóór en na maatregelen, per categorie, met filters eronder.",
    ),
  ],
  "risicos:zo-beoordeel-je-een-risico-opnieuw": [
    img(
      "risico-herbeoordelen",
      "Pagina van een risico met de knop Wijzigen of herbeoordelen",
      "Op de pagina van een risico: (1) Wijzigen of herbeoordelen opent het formulier bovenaan.",
    ),
  ],
  "doelstellingen:in-een-oogopslag": [
    img("doelstellingen", "Doelstellingen met tegels en de doelenmuur", "De pagina Doelstellingen: tegels, en de doelenmuur met een ring per doelstelling."),
    img("smart-overzicht", "Het SMART-overzicht van alle doelstellingen", "Het tabblad SMART-overzicht: per doelstelling S, M, A, R en T."),
  ],
  "doelstellingen:zo-beoordeel-je-de-voortgang": [
    img(
      "doelstelling-beoordelen",
      "Pagina van een doelstelling met het SMART-blok en het formulier Voortgang beoordelen",
      "Voortgang beoordelen: (1) status, (2) gemeten waarde, (3) toelichting, (4) Beoordeling vastleggen. (5) Wijzigen opent de gegevens van de doelstelling bovenaan.",
    ),
  ],
  "audits:wat-en-wanneer": [
    img(
      "auditprogramma",
      "Het auditprogramma met tegels en grafieken",
      "Het auditprogramma: (1) Planning voorstellen maakt een voorstel voor de komende drie jaar.",
    ),
    img(
      "auditprogramma-tijdlijn",
      "De tijdlijn van het auditprogramma",
      "De tijdlijn: per audit tot wanneer hij is afgedekt (groen), wanneer het bijna zover is (geel) en wat te laat is (rood).",
    ),
  ],
  "audits:zo-voer-je-een-audit-uit": [img("audits", "Het overzicht van de audits", "Het overzicht van de audits met status, datum en bevindingen.")],
  "wetgeving:wat-en-wanneer": [
    img("wetgeving", "Het register wet- en regelgeving", "Het register: compliancestatus, toetsingen per maand en de lijst met filters."),
  ],
  "wetgeving:zo-toets-je-een-wettelijke-eis": [
    img(
      "wetgeving-toetsen",
      "Het blok Toetsing vastleggen op de pagina van een wettelijke eis",
      "Toetsing vastleggen: (1) datum, (2) uitkomst, (3) toelichting en bewijs, (4) Toetsing opslaan.",
    ),
  ],
  "milieuaspecten:wat-en-wanneer": [
    img("milieuaspecten", "Het milieuaspectenregister", "Het milieuaspectenregister met risiconiveau, significantie en de tellingen."),
  ],
  "co2:wat-en-wanneer": [
    img(
      "co2",
      "De CO2-footprint per scope",
      "CO2-prestatieladder: footprint per scope, met de tabbladen voor inventaris, voortgang, plan van aanpak en jaarverslag.",
    ),
  ],
  "meldingen:melden": [
    img(
      "melding-nieuw",
      "Het formulier Melding doen",
      "Melding doen: (1) soort melding, (2) wat er is gebeurd, (3) toelichting, (4) directe maatregel, (5) Melding opslaan.",
    ),
  ],
  "meldingen:afhandelen": [
    img(
      "meldingen",
      "Het overzicht van de meldingen",
      "Het overzicht, gescheiden per groep: ongevallen en incidenten, klachten, afwijkingen en verbetervoorstellen.",
    ),
  ],
  "leveranciers:zo-verloopt-de-beoordeling": [
    img("leveranciers", "De beoordelingsronde van leveranciers", "Een beoordelingsronde: voortgang, en per leverancier de beoordelaar, status en stoplichten."),
  ],
  "acties:zo-werk-je-een-actie-af": [
    img(
      "actie-afwerken",
      "Pagina van een actie met de knoppen Start uitvoering, Gereed melden en Wijzigen",
      "Op de pagina van een actie: (1) Start uitvoering, (2) Gereed melden, (3) Wijzigen opent het formulier bovenaan.",
    ),
  ],
  "acties:meerdere-acties-tegelijk-wijzigen": [
    img(
      "acties",
      "De actielijst met vinkjes voor meerdere acties",
      "De actielijst: (1) vink acties aan; daarna verschijnt de balk om ze in één keer te wijzigen.",
    ),
  ],
  "directiebeoordeling:overzicht-en-bestanden-in-sharepoint": [
    img(
      "directiebeoordeling",
      "Het overzicht van de directiebeoordelingen",
      "Overzicht van de directiebeoordelingen. (1) Nieuwe directiebeoordeling vastleggen of maken.",
    ),
  ],
  "stamgegevens:basisgegevens": [
    img("stamgegevens", "Het overzicht van de stamgegevens", "Stamgegevens: klik op een tegel om dat onderdeel te bekijken of te wijzigen."),
  ],
};
