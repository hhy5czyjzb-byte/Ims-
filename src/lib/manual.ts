/**
 * Handleiding van de app (`/handleiding`): uitleg in gewone taal per onderdeel. Teksten in de eenvoudige opmaaktaal van
 * `rich-text.ts` (`**vet**`, regels met `- ` of `1. `). Houd dit bij als een onderdeel verandert of erbij komt;
 * `manual.test.ts` controleert dat elke link naar een bestaande pagina gaat. QHSE kan de teksten in de app aanpassen,
 * aanvullen en verbergen (`buildManual`, AppSetting `manual.edits`).
 */

import { z } from "zod";

export type ManualLink = { href: string; label: string };
export type ManualSection = { title: string; text: string; links?: ManualLink[] };
export type ManualChapter = { id: string; title: string; summary: string; sections: ManualSection[] };

export const MANUAL: ManualChapter[] = [
  {
    id: "start",
    title: "Over het IMS",
    summary: "Wat het IMS is, voor wie, en hoe het is opgebouwd.",
    sections: [
      {
        title: "Wat is het IMS?",
        text: `Het integraal managementsysteem (IMS) van Rouwmaat Groep bundelt alles wat nodig is voor de certificaten in één app: ISO 9001, ISO 14001, de CO2-prestatieladder, VCA**, SCL, de BRL's en SVMS-007.

In plaats van losse Excel-lijsten staan risico's, wetgeving, audits, meldingen, acties, doelstellingen en de CO2-cijfers hier bij elkaar en verwijzen ze naar elkaar. Een actie uit een audit staat dus ook in de actielijst, en een wettelijke eis telt mee als bewijs bij de norm.`,
      },
      {
        title: "Voor wie?",
        text: `- **QHSE** beheert het systeem en mag alles.
- **Middenkader** werkt eigen acties, toetsingen, risico's en beoordelingen bij en kan meldingen doen.
- **Directie** leest alles mee, stelt de contextanalyse, het CO2-jaarverslag en de directiebeoordeling vast.
- **Auditor** (extern) mag alles bekijken, maar niets wijzigen.

Overige medewerkers lezen de documenten via SharePoint/Appy, niet in deze app.`,
      },
      {
        title: "Hoe het samenhangt",
        text: `Alles hangt aan de **normeisen**. Bij elke eis kun je bewijs koppelen: een document, proces, risico, wettelijke eis, milieuaspect, doelstelling, audit of actie. Eén bewijsstuk kan meerdere normen afdekken. Zo zie je per norm hoeveel eisen al afgedekt zijn (de dekking).

Wat er in de app gebeurt, wordt vastgelegd in het **logboek**: wie wat wanneer heeft aangemaakt, gewijzigd of bekeken. Dat is ook bewijs voor de auditor.`,
        links: [{ href: "/normen", label: "Normenbeheer" }],
      },
    ],
  },
  {
    id: "werken",
    title: "Werken met de app",
    summary: "Menu, filters, opslaan, tekstvakken en uitdraaien.",
    sections: [
      {
        title: "Menu en navigeren",
        text: `Links staat het menu. Op een telefoon of tablet zit het achter de knop ☰ bovenin. Met **← Terug** links boven de titel ga je terug naar de vorige pagina. Het kruimelpad ernaast laat zien waar je bent.

Veel onderdelen hebben tabbladen bovenaan (bijvoorbeeld Overzicht, Import). Op de telefoon kun je die opzij vegen.`,
      },
      {
        title: "Filteren",
        text: `Boven de meeste lijsten staan filters. Bij een keuzelijst met vinkjes kun je meerdere waarden kiezen: je ziet dan alles wat aan **een van die keuzes** voldoet. Verschillende filters samen werken als "en". Leeg = alles.

Op de telefoon zitten de filters achter de knop "Filters". Het aantal actieve filters staat erop. Een gefilterde pagina kun je als link bewaren of doorsturen.`,
      },
      {
        title: "Opslaan",
        text: `Er zijn twee manieren:
- **Formulieren** met een knop Opslaan. Gaat er iets mis (bijvoorbeeld een verplicht veld), dan staat de melding boven het formulier en blijft je invoer staan.
- **Direct opslaan**: in checklists, auditvragen en het auditprogramma slaat elk veld zichzelf op zodra je stopt met typen of een keuze maakt. Je ziet dan "✓ Opgeslagen".`,
      },
      {
        title: "Tekstvakken met opmaak",
        text: `Klik in een tekstvak en er verschijnt een balk met **vet**, *cursief*, kopje, opsomming, genummerde lijst en link. Ctrl+B en Ctrl+I werken ook. Plak je tekst uit Word of een website, dan blijft alleen die eenvoudige opmaak over.`,
      },
      {
        title: "Afdrukken, PDF, Excel en Word",
        text: `Rechtsboven op elke pagina staan knoppen om de pagina uit te draaien:
- **PDF / Afdrukken**: zonder menu en knoppen, met logo, datum en je naam in de koptekst.
- **Excel**: bij registers het volledige register met dezelfde filters, in de huisstijl. "CSV (voor herimport)" geeft dezelfde kolommen om later weer in te lezen.
- **Word**: de pagina als bewerkbaar document.

Staat een lijst over meerdere pagina's verdeeld? Klik dan eerst op "Alles tonen".`,
      },
      {
        title: "Paginateksten",
        text: `QHSE kan de uitleg onder de titel van elke pagina aanpassen met "✎ tekst wijzigen". De tekst geldt dan voor alle pagina's van dat soort. "Standaardtekst terugzetten" zet de oorspronkelijke tekst terug.

Ook deze **handleiding** kan QHSE aanpassen: tekst wijzigen, onderdelen en hoofdstukken toevoegen, of een onderdeel verbergen. Een aangepast onderdeel heeft het kenmerk "aangepast" en kan altijd terug naar de standaardtekst.`,
      },
    ],
  },
  {
    id: "mijn-werk",
    title: "Dashboard en Mijn werk",
    summary: "Je dagelijkse startpunt en de wekelijkse herinneringsmail.",
    sections: [
      {
        title: "Dashboard",
        text: `Het dashboard toont de stand van het hele systeem: open acties, meldingen, toetsingen die te laat zijn, dekking per norm, doelstellingen en signalen (bijvoorbeeld een certificaat van een leverancier dat bijna verloopt). Klik op een tegel om naar de lijst te gaan.`,
        links: [{ href: "/", label: "Dashboard" }],
      },
      {
        title: "Mijn werk",
        text: `Op **Mijn werk** staat alles wat bij jou ligt, uit alle onderdelen: je open acties, wettelijke eisen om te toetsen, audits waar je auditor of auditee bent, compliance-audits, leveranciersbeoordelingen, doelstellingen, risico's om te herbeoordelen en meldingen in behandeling.

Bovenaan staat wat **te laat** is of **deze week** aan de beurt is. Toetsingen en herbeoordelingen verschijnen vanaf 90 dagen voor de datum.

QHSE en directie kunnen het werk van een ander bekijken met "Bekijken voor", bijvoorbeeld bij afwezigheid of in een overleg.`,
        links: [{ href: "/mijn-werk", label: "Mijn werk" }],
      },
      {
        title: "Herinneringsmail",
        text: `Elke maandagochtend kun je een mail krijgen met wat te laat is of binnen 14 dagen verloopt. De mail gaat alleen als er iets openstaat.

- QHSE zet de mail **voor iedereen aan of uit** bij Stamgegevens → Herinneringsmail. Standaard staat hij uit.
- Je zet hem **voor jezelf** aan of uit onderaan Mijn werk. QHSE kan dat ook per persoon doen.
- Met "Voorbeeld bekijken" zie je hoe de mail eruitziet, zonder iets te versturen.`,
        links: [
          { href: "/mijn-werk/mail", label: "Voorbeeld van de mail" },
          { href: "/beheer/herinneringen", label: "Instellingen herinneringsmail (QHSE)" },
        ],
      },
    ],
  },
  {
    id: "normen",
    title: "Normenbeheer",
    summary: "Normen, normeisen en de dekking met bewijs.",
    sections: [
      {
        title: "Normen en eisen",
        text: `Per norm staan de eisen in een boom (hoofdstuk → paragraaf → deel-eis). QHSE kan eisen toevoegen, de tekst aanpassen en een eis op **niet van toepassing** zetten (met reden, bijvoorbeeld ISO 9001 8.3 ontwerp). Een eis die niet van toepassing is, telt niet mee in de dekking.`,
        links: [{ href: "/normen", label: "Normenbeheer" }],
      },
      {
        title: "Dekking",
        text: `De dekking is het deel van de eisen (op het laagste niveau) waar minstens één bewijsstuk aan gekoppeld is. Groen vanaf 80%, oranje vanaf 50%, anders rood. Op de pagina van een eis zie je welk bewijs eraan hangt.`,
      },
    ],
  },
  {
    id: "context",
    title: "Context en stakeholders",
    summary: "De contextanalyse, contextfactoren, stakeholders en verplichtingen.",
    sections: [
      {
        title: "Contextanalyse",
        text: `De context- en stakeholderanalyse (Word) lees je in bij Versies. De app deelt het document op in paragrafen, met afbeeldingen.

Een **vastgestelde** versie kan niet meer worden gewijzigd: dat is het bewijs. Met "Wijzigen" maak je een conceptkopie. Die bewerk je in de app en daarna stelt directie of QHSE hem vast. De herbeoordeling staat 12 maanden later op het dashboard.`,
        links: [
          { href: "/context", label: "Context" },
          { href: "/context/versies", label: "Versies en inlezen" },
        ],
      },
      {
        title: "Contextfactoren, stakeholders en verplichtingen",
        text: `Bij het inlezen worden ook de contextfactoren (intern/extern), stakeholders en verplichtingen overgenomen. Contextfactoren koppelen **op naam** aan risico's en milieuaspecten: hernoem je een factor, dan werkt dat door in beide registers.`,
        links: [
          { href: "/context/factoren", label: "Contextfactoren" },
          { href: "/context/stakeholders", label: "Stakeholders" },
        ],
      },
    ],
  },
  {
    id: "processen",
    title: "Processen",
    summary: "Processchema, RACI, termijnen en vrijgave.",
    sections: [
      {
        title: "Een proces lezen",
        text: `Een proces bestaat uit stappen met een schema (van boven naar beneden), wie wat doet (RACI: **R** uitvoeren, **A** eindverantwoordelijk, **C** raadplegen, **I** informeren), termijnen en een link naar het juiste scherm in het IMS. "Werkwijze in één overzicht" zet alles in één tabel, ook om af te drukken.

Je ziet altijd de laatst **vrijgegeven** versie. Eerdere versies staan in de versiegeschiedenis.`,
        links: [{ href: "/processen", label: "Processen" }],
      },
      {
        title: "Een proces aanpassen (QHSE)",
        text: `1. Klik op **Bewerken**. Je ziet een lijst met één regel per stap.
2. Klik bij een stap op **Wijzigen** en beantwoord de vragen (naam, soort, wat daarna, wie). Klik op Opslaan.
3. Bovenaan staan de controles, bijvoorbeeld "precies één A per stap".
4. Klaar? **Vrijgeven**: kies kleine wijziging (+0.1) of grote wijziging (nieuwe hele versie) en beschrijf wat er is veranderd.

Elke wijziging zet een vrijgegeven proces terug op concept, totdat je het opnieuw vrijgeeft.`,
      },
      {
        title: "Afwijkingen en corrigerende maatregelen",
        text: `Het proces "Afwijkingen en corrigerende maatregelen" beschrijft hoe een melding, afwijking of auditbevinding wordt afgehandeld, met de termijnen per klasse (major/minor/observatie). Meldingen en bevindingen verwijzen ernaar met "Werkwijze en termijnen".`,
      },
    ],
  },
  {
    id: "documenten",
    title: "Documentbeheer",
    summary: "Documenten uit SharePoint koppelen als bewijs.",
    sections: [
      {
        title: "Documenten",
        text: `SharePoint blijft de plek van de documenten. Het IMS bewaart alleen een verwijzing met de gegevens (titel, versie, eigenaar) en koppelt het document aan normeisen en processen. Zolang de koppeling met Microsoft 365 er nog niet is, registreer je een document met een link.`,
        links: [{ href: "/documenten", label: "Documentbeheer" }],
      },
    ],
  },
  {
    id: "risicos",
    title: "Risico's en kansen",
    summary: "Het risico- en kansenregister met kans × effect.",
    sections: [
      {
        title: "Beoordelen",
        text: `Score = **kans × effect** (elk 1–5, dus 1–25). Laag 1–7, midden 8–14, hoog 15–25. Het restrisico is de score na maatregelen.

Prioriteit: ★ 1 = strategisch (uit de contextanalyse), 2 = hoog niveau, 3 = regulier. De volgende beoordeling is 12 maanden na "laatst beoordeeld".`,
        links: [{ href: "/risicos", label: "Risico's en kansen" }],
      },
      {
        title: "Maatregelen en rechten",
        text: `Een maatregel leg je vast als actie bij het risico: die komt ook in de actielijst. Middenkader maakt risico's aan en wijzigt eigen risico's; QHSE beheert alles; directie leest mee. De matrix bovenaan is klikbaar: een vakje filtert de lijst.`,
        links: [{ href: "/risicos/import", label: "Importeren uit Excel" }],
      },
    ],
  },
  {
    id: "doelstellingen",
    title: "Doelstellingen",
    summary: "SMART-doelstellingen en de beoordeling van de voortgang.",
    sections: [
      {
        title: "SMART vastleggen",
        text: `Een doelstelling heeft een categorie en is **SMART**: specifiek (doel + toelichting), meetbaar (indicator + streefwaarde), acceptabel (eigenaar), realistisch (onderbouwing) en tijdgebonden (deadline). De app controleert dat bij het opslaan.`,
        links: [{ href: "/doelstellingen", label: "Doelstellingen" }],
      },
      {
        title: "Beoordelen",
        text: `De status verandert alleen via een **beoordeling**: op koers, aandacht nodig, achter op schema, behaald, deels behaald, niet behaald of vervallen. Bij aandacht, achter of niet behaald is een toelichting verplicht. De eigenaar en QHSE kunnen beoordelen. De historie van beoordelingen is het bewijs.`,
      },
    ],
  },
  {
    id: "audits",
    title: "Audits",
    summary: "Auditprogramma, audits uitvoeren, checklists en bevindingen.",
    sections: [
      {
        title: "Auditprogramma en planning",
        text: `Onder Audits → Planning staat het auditprogramma voor 3 jaar. Per audit (code S, V, P1…, B1…, E1…) zie je een balk: **groen** = afgedekt, **geel** = binnenkort weer aan de beurt, **rood** = te laat. Bolletjes zijn uitgevoerde (groen) en geplande (blauw) audits; een P is een projectie.

- Klik op een vakje om een audit in te plannen.
- "Planning voorstellen" verdeelt de audits over de rustigste kwartalen. Er wordt pas iets opgeslagen als je het voorstel accepteert.
- Het tabblad **Normdekking** laat zien welke paragrafen in de cyclus getoetst worden en waar een gat zit.`,
        links: [
          { href: "/audits/cyclus", label: "Auditprogramma" },
          { href: "/audits/cyclus/normdekking", label: "Normdekking" },
        ],
      },
      {
        title: "Een audit uitvoeren",
        text: `1. Maak een audit aan (of plan hem vanuit het programma). Hij krijgt automatisch een nummer zoals AUD-27-03.
2. Kies een **checklist** (vragenlijst) of gebruik de checklist per normeis.
3. Vul per vraag de conclusie, het auditbewijs en het advies in. Dat slaat direct op.
4. Bij "deels" of "niet": klik op **Bevinding vastleggen**.
5. Rond de audit af met een conclusie.

Bovenaan ziet de auditor een signaal als de onafhankelijkheid of competentie niet klopt, bijvoorbeeld als hij zijn eigen werk audit.`,
        links: [{ href: "/audits", label: "Audits" }],
      },
      {
        title: "Checklists",
        text: `Bij Checklists maak je eigen vragenlijsten: per vraag een nummer/artikel, de vraag en de bewijslast. Je kunt vragen ook plakken uit Excel of Word (één per regel). Bij een audit worden de vragen overgenomen, zodat een latere wijziging de oude audit niet verandert.`,
        links: [
          { href: "/audits/checklists", label: "Checklists" },
          { href: "/audits/checklists/import", label: "Auditverslag uit Word inlezen" },
        ],
      },
      {
        title: "Bevindingen afhandelen",
        text: `Een bevinding is major, minor, observatie of verbeterpunt. Afhandelen kan pas als alle acties gereed of vervallen zijn. Bij een major of minor moet er een **corrigerende maatregel met oorzaak** zijn. De oorzaakanalyse vul je in bij die actie.

Het tabblad "Terugkerende bevindingen" laat normeisen zien waar in meerdere audits iets gevonden is.`,
        links: [{ href: "/audits/cyclus/bevindingen", label: "Terugkerende bevindingen" }],
      },
    ],
  },
  {
    id: "wetgeving",
    title: "Wet- en regelgeving",
    summary: "Het wettenregister, toetsingen en de compliance-audit per vestiging.",
    sections: [
      {
        title: "Toetsen",
        text: `Elke wettelijke eis heeft een compliancestatus (voldoet, voldoet deels, voldoet niet, n.v.t.). Die verandert alleen via een **toetsing**: wie toetst, wanneer, met welke uitkomst. De volgende toetsing wordt berekend uit de toetsfrequentie.

- Bij **voldoet niet** is een actie verplicht.
- Bij voldoet of n.v.t. kun je de lopende acties in dezelfde stap op Gereed zetten.
- De eigenaar (middenkader) mag toetsen; QHSE beheert het register.`,
        links: [{ href: "/wetgeving", label: "Wet- en regelgeving" }],
      },
      {
        title: "Compliance-audit per vestiging",
        text: `Met een vragenbank loop je per vestiging na of de wettelijke eisen in de praktijk worden nageleefd. Een audit krijgt de actieve vragen. Afronden kan pas als alles is beoordeeld en elke "voldoet niet" een actie heeft. Groen vanaf 90%, geel vanaf 70%.`,
        links: [
          { href: "/wetgeving/vestigingen", label: "Compliance-audits" },
          { href: "/wetgeving/vestigingen/vragen", label: "Vragenbank" },
        ],
      },
    ],
  },
  {
    id: "milieuaspecten",
    title: "Milieuaspecten",
    summary: "Het milieuaspectenregister (MAR).",
    sections: [
      {
        title: "Beoordelen",
        text: `Risico = **effect × voorkomen × waarschijnlijkheid** (Fine & Kinney). Daarnaast geef je een eigen prioriteit H/M/L. Prio H of M = **significant**. Wijkt de prioriteit af van het risiconiveau, dan geeft de app een signaal: leg dan vast waarom.

Het overzicht telt de aspecten per bedrijfsonderdeel, locatie, contextfactor en thema, net als het overzichtsblad van het MAR.`,
        links: [
          { href: "/milieuaspecten", label: "Milieuaspecten" },
          { href: "/milieuaspecten/overzicht", label: "Overzicht" },
        ],
      },
    ],
  },
  {
    id: "co2",
    title: "CO2-prestatieladder",
    summary: "Footprint, plan van aanpak, wagenpark en het jaarverslag.",
    sections: [
      {
        title: "Gegevens",
        text: `De footprint wordt altijd **live berekend** uit het verbruik × de emissiefactor die gold op de begindatum. Een nieuwe of gecorrigeerde factor werkt dus direct door.

- Het hele CO2-dashboard (Excel) lees je in bij CO2 → Inlezen.
- Losse verbruiken voer je in bij Verbruik (QHSE en middenkader).
- Emissiefactoren beheert QHSE (bron: CO2emissiefactoren.nl).`,
        links: [
          { href: "/co2", label: "CO2-prestatieladder" },
          { href: "/co2/dashboard-import", label: "Dashboard inlezen" },
          { href: "/co2/verbruik", label: "Verbruik" },
        ],
      },
      {
        title: "Verantwoording voor de auditor",
        text: `Het tabblad **Berekening** laat stap voor stap zien hoe elk getal tot stand komt, met de controle dat alles optelt tot de footprint ("✓ sluit"). De knop Excel geeft het rekenbestand met formules.`,
        links: [{ href: "/co2/berekening", label: "Berekening" }],
      },
      {
        title: "Plan van aanpak en doelstellingen",
        text: `Het plan van aanpak toont de maatregelen per emissiestroom, net als in Excel. Maatregelen zijn acties met bron CO2-reductie. Bij "Berekening doelstelling" staan de reductiedoelen per scope en de tussendoelen per jaar.`,
        links: [
          { href: "/co2/plan", label: "Plan van aanpak" },
          { href: "/co2/voortgang", label: "Voortgang" },
        ],
      },
      {
        title: "Jaarverslag",
        text: `Het CO2-jaarverslag is opgebouwd als het verslag voor trede 1. Cijfers en grafieken zijn altijd actueel. Teksten bewerk je direct in het verslag met "Tekst bewerken"; foto's voeg je in de tekst in. Met **Vaststellen** (QHSE of directie) wordt een momentopname bewaard die niet meer verandert.`,
        links: [{ href: "/co2/rapportage", label: "Jaarverslag" }],
      },
    ],
  },
  {
    id: "meldingen",
    title: "Meldingen",
    summary: "Ongevallen, incidenten, klachten, afwijkingen en verbetervoorstellen.",
    sections: [
      {
        title: "Melden",
        text: `**Iedereen mag melden.** Kies het soort melding (ongeval, bijna-ongeval, onveilige situatie, milieu-incident, klacht, afwijking, schade, verbetervoorstel) en beschrijf wat er is gebeurd en wat je direct hebt gedaan. Bij een ongeval leg je ook het letsel, het verzuim en de meldplicht vast.`,
        links: [{ href: "/meldingen", label: "Meldingen" }],
      },
      {
        title: "Afhandelen",
        text: `QHSE of de behandelaar legt de oorzaak vast en maakt acties aan. Afsluiten kan pas als alle acties gereed of vervallen zijn en (behalve bij een verbetervoorstel) de oorzaak én de effectiviteit zijn ingevuld. De lijst is verdeeld in groepen: ongevallen en incidenten, klachten, afwijkingen en verbetervoorstellen.`,
      },
    ],
  },
  {
    id: "leveranciers",
    title: "Leveranciers",
    summary: "De jaarlijkse beoordeling van kritische leveranciers en onderaannemers.",
    sections: [
      {
        title: "Beoordelingsronde",
        text: `1. QHSE opent een **ronde** (bijv. 2026). Elke actieve kritische leverancier krijgt een conceptbeoordeling.
2. QHSE wijst per leverancier een beoordelaar aan. De beoordeling staat dan op diens Mijn werk.
3. De beoordelaar geeft per vraag G (goed), M (matig), S (slecht) of n.v.t. Bij M en S is een toelichting verplicht. Daarna dient hij de beoordeling in.
4. QHSE geeft vrij. Bij voorwaardelijk of afgekeurd is een verbeteractie verplicht.

Veiligheidsvragen vervallen bij een geldig VCA-certificaat. Het aantal klachten en incidenten uit Meldingen staat als hulp bij de vraag.`,
        links: [
          { href: "/leveranciers", label: "Beoordelingen" },
          { href: "/leveranciers/register", label: "Leveranciersregister" },
          { href: "/leveranciers/criteria", label: "Criteria en drempels" },
        ],
      },
    ],
  },
  {
    id: "acties",
    title: "Actielijst",
    summary: "Alle acties uit alle onderdelen, met correctie en corrigerende maatregel.",
    sections: [
      {
        title: "Acties",
        text: `In de actielijst staan alle acties, waar ze ook vandaan komen: audits, meldingen, risico's, wetgeving, leveranciers, doelstellingen, CO2 en de directiebeoordeling. Bij elke actie staat de herkomst als link. Je ziet en wijzigt je eigen acties; QHSE ziet en wijzigt alles.

Het tabblad **Auditbevindingen** toont de opvolging van alle bevindingen.`,
        links: [
          { href: "/acties", label: "Actielijst" },
          { href: "/acties?tab=audit", label: "Auditbevindingen" },
        ],
      },
      {
        title: "Correctie of corrigerende maatregel?",
        text: `- Een **correctie** lost het probleem direct op (de schade herstellen).
- Een **corrigerende maatregel** neemt de oorzaak weg, zodat het niet opnieuw gebeurt.

Bij een corrigerende maatregel moet de **oorzaak** zijn ingevuld voordat je hem op Gereed zet. Bij het aanmaken hoeft dat nog niet. Vul de oorzaak later in op de actiepagina met "Oorzaak opslaan".`,
      },
    ],
  },
  {
    id: "directiebeoordeling",
    title: "Directiebeoordeling",
    summary: "De directiebeoordeling als dia's in het eigen PowerPoint-template.",
    sections: [
      {
        title: "Opbouwen en vaststellen",
        text: `Een nieuwe directiebeoordeling is een kopie van de vorige (of de standaardopbouw). Elke dia bewerk je in de app. Kengetallen, tabellen en grafieken met een bron uit het IMS vul je met **Cijfers bijwerken uit IMS**. "PowerPoint" maakt een bewerkbaar .pptx-bestand.

Na **Vaststellen** (directie of QHSE) kan hij niet meer worden gewijzigd. Besluiten worden acties met bron directiebeoordeling.`,
        links: [
          { href: "/directiebeoordeling", label: "Directiebeoordeling" },
          { href: "/directiebeoordeling/import", label: "Template inlezen" },
        ],
      },
    ],
  },
  {
    id: "stamgegevens",
    title: "Stamgegevens (QHSE)",
    summary: "Vestigingen, bedrijfsonderdelen, gebruikers, keuzelijsten en het logboek.",
    sections: [
      {
        title: "Basisgegevens",
        text: `Bij Stamgegevens beheert QHSE de vestigingen, bedrijfsonderdelen (met andere namen voor de import), functies en de **keuzelijsten**, zoals de categorie ongeval of het thema van een risico. Hernoem je een keuze, dan werkt dat door in alle records. Een keuze die in gebruik is, kun je verbergen maar niet verwijderen.`,
        links: [
          { href: "/beheer", label: "Stamgegevens" },
          { href: "/beheer/keuzelijsten", label: "Keuzelijsten" },
        ],
      },
      {
        title: "Gebruikers",
        text: `Voeg een persoon toe met naam, e-mail, rol en functie, zodat hij eigenaar of auditor kan zijn. Bij de persoon kun je:
- een **uitnodiging** sturen of een nieuwe wachtwoordlink (7 dagen geldig);
- een vast wachtwoord instellen (bijvoorbeeld voor de externe auditor, rol Auditor = alleen lezen);
- het wachtwoord intrekken.

Een persoon die ergens aan gekoppeld is, kun je niet verwijderen; zet hem dan op niet actief.`,
        links: [{ href: "/beheer/gebruikers", label: "Gebruikers" }],
      },
      {
        title: "Logboek",
        text: `In het logboek staat elke wijziging, inlog en elk bekeken detail, met wie en wanneer. Ook de auditor kan het logboek inzien.`,
        links: [{ href: "/beheer/logboek", label: "Logboek" }],
      },
    ],
  },
  {
    id: "importeren",
    title: "Importeren uit Excel",
    summary: "Bestaande registers in één keer inlezen.",
    sections: [
      {
        title: "Zo werkt het",
        text: `1. Kies bij het register **Importeren** en selecteer het Excel-bestand. Het bestand wordt in je eigen browser gelezen.
2. Kies het tabblad. De app stelt voor welke kolom bij welk veld hoort; pas dat zo nodig aan.
3. Bekijk het voorbeeld en klik op Importeren.

Bestaande regels worden bijgewerkt op nummer. Lege cellen wissen niets. Opnieuw inlezen maakt niets dubbel.`,
      },
      {
        title: "Volgorde bij een eerste vulling",
        text: `Registers verwijzen naar elkaar. Lees ze daarom in deze volgorde in:
1. Vestigingen
2. Risico's en kansen
3. Wet- en regelgeving
4. Auditvragen (compliance-audit)
5. Milieuaspecten (MAR)`,
        links: [
          { href: "/beheer/vestigingen-import", label: "Vestigingen inlezen" },
          { href: "/risicos/import", label: "Risico's inlezen" },
          { href: "/wetgeving/import", label: "Wetgeving inlezen" },
          { href: "/wetgeving/vestigingen/import", label: "Auditvragen inlezen" },
          { href: "/milieuaspecten/import", label: "Milieuaspecten inlezen" },
        ],
      },
    ],
  },
];

/** Hoofdstukken met alleen de onderdelen waarin de zoekterm voorkomt (titel, tekst of link). Leeg = alles. */
export function searchManual<C extends ManualChapter>(query: string, chapters: C[]): C[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return chapters;
  const hit = (s: string) => {
    const t = s.toLowerCase();
    return words.every((w) => t.includes(w));
  };
  return chapters
    .map((c) => ({
      ...c,
      sections: c.sections.filter((s) => hit([c.title, s.title, s.text, ...(s.links ?? []).map((l) => l.label)].join(" "))),
    }))
    .filter((c) => c.sections.length);
}

// ─── Bewerken door QHSE ────────────────────────────────────────────────────────────────────────────────────────────
// De standaardtekst staat hierboven in de code (en wordt met updates bijgewerkt); wat QHSE wijzigt, toevoegt of verbergt
// staat apart in AppSetting `manual.edits`. Een aangepast onderdeel blijft aangepast, ook als de standaardtekst verandert;
// "Standaardtekst terugzetten" haalt de aanpassing weg.

export const MANUAL_EDITS_KEY = "manual.edits";
export const MANUAL_TEXT_MAX = 20000;

const editsSchema = z.object({
  sections: z.record(z.string(), z.object({ title: z.string(), text: z.string() })).default({}),
  hidden: z.array(z.string()).default([]),
  added: z.array(z.object({ id: z.string(), chapterId: z.string(), title: z.string(), text: z.string() })).default([]),
  chapters: z.record(z.string(), z.object({ title: z.string(), summary: z.string() })).default({}),
  addedChapters: z.array(z.object({ id: z.string(), title: z.string(), summary: z.string() })).default([]),
});
export type ManualEdits = z.infer<typeof editsSchema>;

export function parseManualEdits(raw: string | null | undefined): ManualEdits {
  try {
    return editsSchema.parse(raw ? JSON.parse(raw) : {});
  } catch {
    return editsSchema.parse({});
  }
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Vaste sleutel van een standaardonderdeel (hoofdstuk + titel); toegevoegde onderdelen: "x:<id>". */
export const defaultSectionKey = (chapterId: string, title: string) => `${chapterId}:${slug(title)}`;
export const addedSectionKey = (id: string) => `x:${id}`;
/** Anker van een onderdeel binnen de pagina. */
export const sectionAnchor = (key: string) => key.replace(/[^a-zA-Z0-9]+/g, "-");

export type ManualSectionView = ManualSection & { key: string; custom: boolean; edited: boolean; hidden: boolean };
export type ManualChapterView = { id: string; title: string; summary: string; custom: boolean; edited: boolean; sections: ManualSectionView[] };

/** De handleiding zoals hij getoond wordt: standaard + aanpassingen. Verborgen onderdelen alleen met `includeHidden`. */
export function buildManual(edits: ManualEdits, opts: { includeHidden?: boolean } = {}, defaults: ManualChapter[] = MANUAL): ManualChapterView[] {
  const hidden = new Set(edits.hidden);
  const chapters: ManualChapterView[] = [
    ...defaults.map((c) => {
      const ch = edits.chapters[c.id];
      return {
        id: c.id,
        title: ch?.title || c.title,
        summary: ch ? ch.summary : c.summary,
        custom: false,
        edited: !!ch,
        sections: c.sections.map((s) => {
          const key = defaultSectionKey(c.id, s.title);
          const e = edits.sections[key];
          return { ...s, title: e?.title || s.title, text: e ? e.text : s.text, key, custom: false, edited: !!e, hidden: hidden.has(key) };
        }),
      };
    }),
    ...edits.addedChapters.map((c) => ({ ...c, custom: true, edited: false, sections: [] as ManualSectionView[] })),
  ];
  const byId = new Map(chapters.map((c) => [c.id, c]));
  for (const a of edits.added) {
    byId.get(a.chapterId)?.sections.push({ title: a.title, text: a.text, key: addedSectionKey(a.id), custom: true, edited: false, hidden: false });
  }
  if (opts.includeHidden) return chapters;
  return chapters.map((c) => ({ ...c, sections: c.sections.filter((s) => !s.hidden) })).filter((c) => c.custom || c.sections.length);
}

/** Het standaardonderdeel bij een sleutel (voor terugzetten en vergelijken). */
export function defaultSection(key: string, defaults: ManualChapter[] = MANUAL): ManualSection | undefined {
  for (const c of defaults) for (const s of c.sections) if (defaultSectionKey(c.id, s.title) === key) return s;
  return undefined;
}
