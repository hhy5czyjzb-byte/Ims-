/**
 * Handleiding van de app (`/handleiding`): per onderdeel waarom het moet (de norm), wat er wanneer moet gebeuren en hoe je
 * het in de app doet. Inlezen hoort bij de eerste inrichting en staat alleen in het laatste hoofdstuk. Teksten in de eenvoudige opmaaktaal van
 * `rich-text.ts` (`**vet**`, regels met `- ` of `1. `). Houd dit bij als een onderdeel verandert of erbij komt;
 * `manual.test.ts` controleert dat elke link naar een bestaande pagina gaat. QHSE kan de teksten in de app aanpassen,
 * aanvullen en verbergen (`buildManual`, AppSetting `manual.edits`).
 */

import { z } from "zod";
import { MANUAL_IMAGES, type ManualImage } from "@/lib/manual-images";

export type ManualLink = { href: string; label: string };
export type ManualSection = { title: string; text: string; links?: ManualLink[]; images?: ManualImage[] };
export type ManualChapter = { id: string; title: string; summary: string; sections: ManualSection[] };

export const MANUAL: ManualChapter[] = [
  {
    id: "start",
    title: "Over het IMS",
    summary: "Wat het IMS is, voor wie, en hoe het samenhangt.",
    sections: [
      {
        title: "Wat is het IMS?",
        text: `Het integraal managementsysteem (IMS) van Rouwmaat Groep is de plek waar we bijhouden dat we doen wat de normen vragen: ISO 9001, ISO 14001, de CO2-prestatieladder, VCA**, SCL, de BRL's en SVMS-007.

De normen vragen geen papieren systeem, maar dat we **aantoonbaar** werken volgens de cirkel plannen → doen → controleren → verbeteren. Het IMS helpt daarbij: het houdt bij wat er moet gebeuren, wanneer, door wie, en legt vast dat het gebeurd is. Dat laatste is het bewijs voor de auditor.`,
      },
      {
        title: "Voor wie?",
        text: `- **QHSE** beheert het systeem, bewaakt de termijnen en mag alles.
- **Middenkader** toetst de eigen wettelijke eisen, voert acties uit, beoordeelt doelstellingen en leveranciers, en doet meldingen.
- **Directie** leest mee en stelt vast: de contextanalyse, het CO2-jaarverslag en de directiebeoordeling.
- **Auditor** (extern) mag bekijken, maar niets wijzigen.

Dit is de standaard; QHSE kan per rol instellen welke onderdelen iemand ziet en wat hij mag, zelf rollen toevoegen en met **Bekijk als rol** controleren hoe dat eruitziet (Stamgegevens → Rollen en rechten). Per persoon kan QHSE een **eigen afdeling** kiezen: de lijsten tonen dan standaard die bedrijfsonderdelen (met **Alles tonen** zie je alles). Overige medewerkers lezen de documenten via SharePoint/Appy, niet in deze app.`,
      },
      {
        title: "Hoe het samenhangt",
        text: `Alles in het IMS hangt aan elkaar:
- Uit de **context** volgen de **risico's en kansen**.
- Uit risico's, wetgeving en milieuaspecten volgen **doelstellingen** en **acties**.
- **Audits**, **toetsingen** en **meldingen** laten zien of het werkt; wat niet goed gaat wordt een **actie**.
- In de **directiebeoordeling** kijkt de directie eens per jaar naar het geheel en stuurt bij.

Elk onderdeel kan als bewijs aan een **normeis** hangen. Zo zie je per norm welke eisen afgedekt zijn.`,
        links: [{ href: "/normen", label: "Normenbeheer" }],
      },
    ],
  },
  {
    id: "jaarcyclus",
    title: "Wat moet er gebeuren en wanneer",
    summary: "De vaste momenten van het IMS: doorlopend, per kwartaal en per jaar.",
    sections: [
      {
        title: "Doorlopend",
        text: `- **Meldingen** (ongevallen, incidenten, klachten, afwijkingen) direct melden en binnen de termijnen van het proces afhandelen.
- **Acties** uitvoeren vóór de deadline en op Gereed zetten; bij een corrigerende maatregel eerst de oorzaak invullen.
- **Wettelijke eisen toetsen** zodra de volgende toetsing eraan komt (staat op Mijn werk vanaf 90 dagen vooraf).
- **Nieuwe of gewijzigde wetgeving** toevoegen aan het register.
- **Documenten**: herzien als de volgende revisie eraan komt (revisiedatum + revisietermijn, standaard eens per jaar) en daarna de versie en revisiedatum bijwerken.`,
      },
      {
        title: "Elk kwartaal",
        text: `- **Doelstellingen beoordelen**: hoe staat het ervoor? (standaard elke 3 maanden)
- **Interne audits** uitvoeren volgens het auditprogramma.
- **Openstaande acties** nalopen in de actielijst: wat is te laat, wie moet er wat doen?
- Vóór een externe audit: de **normmatrix** bekijken (audit-ready-score per norm) en de aandachtspunten oppakken.`,
      },
      {
        title: "Elk jaar",
        text: `- **Risico's en kansen herbeoordelen** (elk risico 12 maanden na de vorige beoordeling).
- **Contextanalyse** herbeoordelen en opnieuw vaststellen.
- **Milieuaspecten** nalopen: kloppen de beoordeling en prioriteit nog?
- **Compliance-audit** per vestiging.
- **Leveranciersbeoordeling**: ronde openen, beoordelen en vrijgeven vóór 31 december.
- **CO2**: verbruik van het jaar compleet maken, footprint controleren, plan van aanpak bijwerken en het **jaarverslag vaststellen**.
- **Directiebeoordeling** houden en vaststellen.
- **Auditprogramma**: planning voor het volgende jaar maken.`,
      },
      {
        title: "Waar zie je wat er moet gebeuren?",
        text: `Je hoeft dit niet te onthouden. **Mijn werk** laat per persoon zien wat er openstaat en wat te laat is. Het **dashboard** laat QHSE de stand van het hele systeem zien, met signalen als iets verloopt. Als QHSE de **herinneringsmail** aanzet, krijgt iedereen op maandag een mail met wat te laat is of binnenkort verloopt.`,
        links: [
          { href: "/mijn-werk", label: "Mijn werk" },
          { href: "/", label: "Dashboard" },
        ],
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
        text: `Links staat het menu. Het blijft staan als je de pagina scrollt. Met **«** rechtsboven in het menu klap je het in tot een smalle strook (meer ruimte voor brede tabellen); met ☰ in die strook klap je het weer uit. De app onthoudt je keuze. Op een telefoon of tablet zit het menu achter de knop ☰ bovenin. Met **← Terug** links boven de titel ga je terug naar de vorige pagina.

Veel onderdelen hebben tabbladen bovenaan. Op de telefoon kun je die opzij vegen.`,
      },
      {
        title: "Zoeken",
        text: `Bovenaan het menu staat een **zoekvak** (sneltoets: druk op **/**). Het zoekt in één keer door acties, risico's en kansen, wet- en regelgeving, meldingen, audits en bevindingen, milieuaspecten, doelstellingen, documenten, normeisen, bewijsbronnen, processen en leveranciers. Elk woord moet voorkomen; met "aanhalingstekens" zoek je op een zinsdeel. Op nummer kan ook: #12 (actie), R-003 of K-002 (risico/kans), W-001 (wettelijke eis), M-004 (melding), AU-002 (audit), AU-002/1 (bevinding), MA-010 (milieuaspect), D-002 (doelstelling), of het eigen nummer uit het register (R01, W001). Met de knoppen boven de resultaten toon je alleen één soort. Onderdelen die voor jouw rol verborgen zijn, worden niet doorzocht.`,
        links: [{ href: "/zoeken", label: "Zoeken" }],
      },
      {
        title: "Filteren",
        text: `Boven de meeste lijsten staan filters. Bij een keuzelijst met vinkjes kun je meerdere waarden kiezen: je ziet dan alles wat aan **een van die keuzes** voldoet. Verschillende filters samen werken als "en". Bij het filter Bedrijfsonderdeel betekent **Bedrijfsbreed (geen onderdeel)** alles zonder bedrijfsonderdeel. Is er voor jou een eigen afdeling ingesteld, dan staat dat filter standaard op jouw afdeling (met **Alles tonen** zie je alles). Op de telefoon zitten de filters achter de knop "Filters".`,
      },
      {
        title: "Opslaan",
        text: `- **Formulieren** hebben een knop Opslaan. Gaat er iets mis, dan staat de melding boven het formulier en blijft je invoer staan.
- **Wijzigen**: op de pagina van een actie, risico, doelstelling, wettelijke eis, milieuaspect of melding staat rechtsboven de knop **✎ Wijzigen**. Het formulier opent dan boven aan de pagina; na Opslaan (of **✕ Sluiten**) gaat het weer dicht.
- In checklists, auditvragen en het auditprogramma slaat elk veld **zichzelf op** zodra je stopt met typen of een keuze maakt ("✓ Opgeslagen").

Alles wat je wijzigt komt in het **logboek**: wie, wat en wanneer.`,
      },
      {
        title: "Tekstvakken met opmaak",
        text: `Klik in een tekstvak en er verschijnt een balk met **vet**, *cursief*, kopje, opsomming, genummerde lijst en link. Ctrl+B en Ctrl+I werken ook.`,
      },
      {
        title: "Afdrukken, PDF, Excel en Word",
        text: `Rechtsboven op elke pagina staan knoppen om de pagina uit te draaien als **PDF**, **Excel** of **Word**, met logo, datum en je naam. Bij registers geeft Excel het volledige register met dezelfde filters. Staat een lijst over meerdere pagina's verdeeld? Klik dan eerst op "Alles tonen".`,
      },
      {
        title: "Teksten in de app aanpassen",
        text: `QHSE kan de uitleg onder de titel van elke pagina aanpassen met "✎ tekst wijzigen". Ook deze **handleiding** kan QHSE aanpassen: tekst wijzigen, onderdelen en hoofdstukken toevoegen, of een onderdeel verbergen. Een aangepast onderdeel kan altijd terug naar de standaardtekst.`,
      },
    ],
  },
  {
    id: "mijn-werk",
    title: "Mijn werk en herinneringsmail",
    summary: "Je dagelijkse startpunt en de wekelijkse mail.",
    sections: [
      {
        title: "Mijn werk",
        text: `Op **Mijn werk** staat alles wat bij jou ligt: open acties, wettelijke eisen om te toetsen, audits waar je auditor of auditee bent, compliance-audits, leveranciersbeoordelingen, doelstellingen, risico's om te herbeoordelen en meldingen in behandeling.

Bovenaan staat **Eerst doen**: wat te laat is of deze week aan de beurt is. Klik op een regel om er direct mee aan de slag te gaan. QHSE en directie kunnen met "Bekijken voor" het werk van een ander bekijken, bijvoorbeeld bij afwezigheid.`,
        links: [{ href: "/mijn-werk", label: "Mijn werk" }],
      },
      {
        title: "Herinneringsmail",
        text: `Op maandagochtend kan iedereen een mail krijgen met wat te laat is of binnen 14 dagen verloopt. De mail gaat alleen als er iets openstaat.
- QHSE zet de mail **voor iedereen aan of uit** bij Stamgegevens → Herinneringsmail.
- Je zet hem **voor jezelf** aan of uit onderaan Mijn werk.`,
        links: [{ href: "/beheer/herinneringen", label: "Instellingen herinneringsmail (QHSE)" }],
      },
    ],
  },
  {
    id: "normen",
    title: "Normenbeheer",
    summary: "Normeisen en de dekking met bewijs.",
    sections: [
      {
        title: "Normen en dekking",
        text: `Per norm staan de eisen in een boom (hoofdstuk → paragraaf → deel-eis). Bij elke eis zie je welk bewijs eraan hangt. De **dekking** is het deel van de eisen waar minstens één bewijsstuk aan gekoppeld is: groen vanaf 80%, oranje vanaf 50%.

Bewijs is: een document, proces of processtap, risico of kans, wettelijke eis, milieuaspect, doelstelling, of een **bewijsbron** zoals de context- en stakeholderanalyse (zie hieronder).

Geldt een eis niet voor ons (bijvoorbeeld ISO 9001 8.3 ontwerp), dan zet QHSE die op **niet van toepassing**, met de reden. Die eis telt dan niet mee.

Op de pagina van een norm zie je standaard alleen de **eisen die meetellen**, met het hoofdstuk erboven in kleine letters. **Alles tonen** laat ook de hoofdstukken, kopjes en eisen die niet van toepassing zijn zien. Vraagt een eis hetzelfde als een paragraaf van een andere norm (deel 1 van de CO2-prestatieladder en ISO 14001), dan staat er "Gelijk aan …" bij en telt het bewijs van die paragraaf mee ("Bewijs via ISO 14001 …").`,
        links: [{ href: "/normen", label: "Normenbeheer" }],
      },
      {
        title: "Relatiematrix",
        text: `Sommige normen (bijvoorbeeld SVMS-007) vragen een **relatiematrix**: per normeis welke documenten van het handboek hem afdekken. In het IMS staat die apart in **Normenbeheer → Relatiematrix**, opgemaakt zoals de relatietabellen in het handboek. Kies bovenaan de norm.

- Links staan de normeisen (rode regels = hoofdstukken van de norm), bovenaan alle documenten van het handboek, gegroepeerd per hoofdstuk van het handboek.
- **Hoofdstukken als kolom**: QHSE kiest boven de matrix bij **Hoofdstukken** of de hoofdstukken van het handboek als **grijze kolom**, als **gewone kolom** (zoals in Excel) of **niet** worden getoond. Dat geldt voor iedereen en ook voor de afdruk. Is een kolom ten onrechte als hoofdstuk herkend, klik er dan in de bewerkmodus op en kies **Dit is een document, geen hoofdstuk**; de kolom blijft op dezelfde plek. Omgekeerd maakt **Dit is een hoofdstuk** (bij een kolomkop zonder kruisjes) van een kolom een hoofdstuk.
- **Niet in de handboekindeling** is geen hoofdstuk: daar staan documenten die wel kruisjes bij deze norm hebben (bijvoorbeeld gekoppeld in Documentbeheer), maar geen plek in de handboekindeling. Klik er in de bewerkmodus op en zet elk document in een hoofdstuk, of kies **Kruisjes bij … weghalen**. Staat er niets meer onder, dan verdwijnt de kolom vanzelf.
- Een **kruisje** betekent: dit document dekt deze normeis af. Het is dezelfde koppeling als bij het document (Koppelingen wijzigen) en telt mee in de **normdekking**.
- De kolom **Niet van toepassing** zet een normeis op n.v.t.; die telt dan niet mee. Bij een paragraaf met onderliggende eisen geldt dat voor alles eronder.
- **Grijze regels zijn kopregels**: een paragraaf met onderliggende eisen (bijvoorbeeld 2.1 met 2.1.1, 2.1.2 …) is vanzelf grijs; de regels eronder zijn de invulling en alleen die tellen mee. Is een regel zonder onderliggende eisen toch alleen een kopje, klik dan in de bewerkmodus op **kop** bij het nummer: de regel wordt grijs en telt niet mee. Nogmaals klikken maakt er weer een gewone normeis van.
- **Matrix bewerken** (QHSE): klik op de knop **✎ Matrix bewerken**. Dan klik je op een vakje om een kruisje te zetten of weg te halen, op een **kolomkop** om het document te wijzigen (titel, nummer, link, hoofdstuk, verschuiven, uit de matrix halen), op een **hoofdstukkolom** om het hoofdstuk te wijzigen en op een **regel** om de normeis te wijzigen, een regel toe te voegen of een losse regel te verwijderen. Met **+ Kolom**, **+ Hoofdstuk** en **+ Regel** voeg je iets toe. Alles wordt direct opgeslagen en staat in het logboek. Klaar? **✓ Klaar met bewerken**.
- **Koppelen aan een bestaand document**: een kolom met een oranje streep onder de kop heeft nog geen link naar SharePoint. Staat het document al in Documentbeheer, klik dan op de kolomkop en kies bij "Staat dit document al in Documentbeheer?" het bestaande document (het IMS stelt het best passende voor) en klik op **Koppelen**. De kruisjes gaan mee, het bestaande document krijgt deze plek in de matrix en het dubbele document verdwijnt. Hetzelfde kan op de pagina van het document in Documentbeheer.
- Een rode stip (●) betekent: nog geen document. Met "normeisen zonder document" zie je alleen die; met "Alleen kolommen met een kruisje" wordt de matrix smaller.
- De kolommen (hoofdstukken van het handboek en de documenten eronder) stelt QHSE in onder **Handboekindeling**: hoofdstuk toevoegen of hernoemen, een document in een ander hoofdstuk zetten of verschuiven. Die indeling geldt voor de matrix van elke norm.
- Met **Afdrukken / PDF** of **Excel** maak je de matrix voor het handboek of de auditor.

Documenten zonder link naar SharePoint staan in Documentbeheer als "Nog geen link": koppel ze aan het bestaande document of vul de link aan.`,
        links: [
          { href: "/normen/relatiematrix", label: "Relatiematrix" },
          { href: "/normen/relatiematrix/indeling", label: "Handboekindeling" },
          { href: "/documenten?filter=zonderlink", label: "Documenten zonder link" },
        ],
      },
      {
        title: "Eigen bewijsbronnen",
        text: `Sommige onderdelen van het IMS zijn zelf het bewijs voor een normeis, zonder dat er een document aan hangt: de context- en stakeholderanalyse (4.1 en 4.2), de leveranciersbeoordeling (ISO 9001 8.4), de interne audits (9.2), de directiebeoordeling (9.3), de meldingen met corrigerende maatregelen (10.2). Hetzelfde geldt voor registraties buiten het IMS, zoals een keuringsregister of de toolboxregistratie in Appy. Die leg je zelf vast als **bewijsbron**; daar hoeft niets voor geprogrammeerd te worden.

**Wat en wanneer**: QHSE, bij het inrichten en als er een onderdeel of registratie bijkomt. Bekijk het lijstje bij de jaarlijkse voorbereiding op de externe audit.

**Zo doe je het**
1. Ga naar **Normenbeheer** → **Bewijsbronnen**.
2. De eerste keer: klik **Voorstel toevoegen**. Dan komen (naast de context) de leveranciersbeoordeling, audits, directiebeoordeling, meldingen en de compliance-audit per vestiging erin, gekoppeld aan de paragrafen die erbij horen. Pas ze daarna aan of verwijder wat je niet wilt.
3. Iets anders toevoegen: **Bewijsbron toevoegen**. Vul een naam in, kies het **onderdeel van het IMS** (of laat leeg als het bewijs erbuiten staat), eventueel een **link** (een pagina in het IMS, bijvoorbeeld /wetgeving/vestigingen, of een SharePoint-/Appy-adres) en een omschrijving: wat is het bewijs en waar vindt de auditor het. Vink de **normeisen** aan. Kies je een hoofdstuk, dan worden de paragrafen eronder meegekoppeld.
4. Je kunt ook vanaf de pagina van een normeis een bron koppelen of loskoppelen (blok **Bewijsbronnen**).
5. Bij **Context en stakeholders** staat onderaan het blok **Normeisen**: dat is dezelfde bewijsbron ("Context- en stakeholderanalyse"), dus wat je daar aanvinkt zie je ook onder Bewijsbronnen en omgekeerd. De context staat er vanaf het begin in (4.1 en 4.2); bij de andere onderdelen voeg je de bron zelf toe.

Een bron die je op **niet actief** zet, blijft bewaard maar telt niet meer mee in de dekking.

**Bewijs voor de auditor**: bij de normeis staat welke bron het bewijs levert, met een link ernaartoe. Wijzigingen staan in het logboek.`,
        links: [{ href: "/normen/bewijsbronnen", label: "Bewijsbronnen" }],
      },
      {
        title: "Normmatrix en audit-ready-score",
        text: `Vóór een externe audit wil je weten: zijn we klaar? Open **Normenbeheer** → tabblad **Audit-ready-score**. Per norm zie je:

- **Bewijs gekoppeld**: hoeveel eisen minstens één bewijsstuk hebben;
- **Getoetst in de cyclus**: hoeveel eisen dit jaar of de 2 jaren ervoor in een afgeronde audit zijn getoetst (en hoeveel er gepland zijn);
- **Open bevindingen**: major, minor en observaties die nog openstaan.

De **score** (0–100) telt die drie samen: 50% bewijs, 30% getoetst en 20% bevindingen (min 25 per open major, min 10 per open minor). Vanaf 85 en zonder open major is een norm **audit-ready**, vanaf 65 **bijna**. Onder de score staat wat het meeste oplevert. Met **Eisen bekijken** of **Alleen aandachtspunten** zie je per eis wat ontbreekt, met links naar de eis en de audit. Eisen die niet van toepassing zijn tellen niet mee.

**Bewijs voor de auditor**: de matrix laat per eis zien waar het bewijs staat en wanneer hij voor het laatst is getoetst.`,
        links: [{ href: "/normen/matrix", label: "Normmatrix" }],
      },
    ],
  },
  {
    id: "context",
    title: "Context en stakeholders",
    summary: "De contextanalyse jaarlijks herbeoordelen en vaststellen.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 en ISO 14001 (4.1 en 4.2) vragen dat we weten wat er binnen en buiten de organisatie speelt (de **contextfactoren**), wie onze **stakeholders** zijn en wat ze van ons verwachten. Daaruit volgen de risico's en kansen en de verplichtingen.`,
      },
      {
        title: "Wat en wanneer",
        text: `- De contextanalyse wordt **elk jaar** herbeoordeeld (en eerder bij een grote verandering, zoals een overname of nieuwe activiteit). De datum staat bij de versie; het dashboard waarschuwt.
- Een **vastgestelde** versie kan niet meer worden gewijzigd: dat is het bewijs van wat er op dat moment gold.`,
      },
      {
        title: "Zo herbeoordeel je de contextanalyse",
        text: `1. Open Context en kies **Wijzigen (nieuwe conceptversie maken)**.
2. Loop de paragrafen langs en pas aan wat veranderd is (**Paragraaf opslaan**).
3. Werk de contextfactoren en stakeholders bij. Leidt een nieuwe factor tot een risico of kans? Voeg die toe in het risicoregister.
4. Directie of QHSE klikt **Vaststellen**. De vorige versie blijft bewaard als vervangen versie.`,
        links: [
          { href: "/context", label: "Context" },
          { href: "/context/versies", label: "Versies" },
        ],
      },
    ],
  },
  {
    id: "processen",
    title: "Processen",
    summary: "Werkwijzen vastleggen, wijzigen en vrijgeven.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 (4.4) vraagt dat we onze processen kennen: wat er gebeurt, in welke volgorde, wie verantwoordelijk is en hoe we weten of het goed gaat. Een proces in het IMS laat dat zien met een schema, een RACI (**R** uitvoeren, **A** eindverantwoordelijk, **C** raadplegen, **I** informeren) en termijnen.`,
      },
      {
        title: "Wat en wanneer",
        text: `- Iedereen ziet de laatst **vrijgegeven** versie.
- Verandert een werkwijze, dan past QHSE het proces aan en geeft het opnieuw vrij. Zo is altijd terug te zien wat wanneer gold.`,
      },
      {
        title: "Zo pas je een proces aan (QHSE)",
        text: `1. Klik op **Bewerken**. Je ziet een lijst met één regel per stap.
2. Klik bij een stap op **Wijzigen** en beantwoord de vragen (naam, soort, wat daarna, wie). Klik op Opslaan.
3. Bovenaan staan de controles, bijvoorbeeld "precies één A per stap".
4. Klaar? **Vrijgeven**: kies kleine wijziging of grote wijziging en beschrijf wat er is veranderd.`,
        links: [{ href: "/processen", label: "Processen" }],
      },
    ],
  },
  {
    id: "documenten",
    title: "Documentbeheer",
    summary: "Documenten actueel houden en koppelen als bewijs.",
    sections: [
      {
        title: "Waarom en hoe",
        text: `ISO 9001 en ISO 14001 (7.5) vragen dat documenten actueel, goedgekeurd en vindbaar zijn. De documenten zelf staan in **SharePoint**. Het IMS bewaart een verwijzing met nummer, versie, eigenaar en revisiedatum, en koppelt het document aan normeisen en processen.

Na een revisie van een document werk je in het IMS de **versie** en **revisiedatum** bij. Een nieuw document voeg je toe met **Document toevoegen (link naar SharePoint)**: plak de link naar het document in SharePoint.`,
        links: [{ href: "/documenten", label: "Documentbeheer" }],
      },
      {
        title: "Revisietermijn",
        text: `De **revisiedatum** is de datum waarop een document voor het laatst is herzien. De **volgende revisie** is die datum plus de **revisietermijn**: standaard 12 maanden (eens per jaar). QHSE stelt de termijn in bij **Stamgegevens → Documenten**.

In de lijst staat een document pas op **Revisie** (het moet herzien worden) als de volgende revisie voorbij is, en op **Binnenkort** als die binnen 30 dagen valt. Met het filter "Revisie nu of binnen 30 dagen" zie je wat aan de beurt is; het dashboard telt hetzelfde.`,
        links: [
          { href: "/beheer/documenten", label: "Revisietermijn instellen" },
          { href: "/documenten?filter=revisie", label: "Documenten aan de beurt" },
        ],
      },
    ],
  },
  {
    id: "risicos",
    title: "Risico's en kansen",
    summary: "Risico's en kansen beoordelen, maatregelen nemen en jaarlijks herbeoordelen.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 en ISO 14001 (6.1) vragen dat we de risico's en kansen kennen die volgen uit onze context, stakeholders, wetgeving en milieuaspecten, en dat we er maatregelen voor nemen en nagaan of die werken. VCA vraagt hetzelfde voor veiligheid (de RI&E; categorie arbo).`,
      },
      {
        title: "Wat en wanneer",
        text: `- Elk risico en elke kans heeft een **eigenaar**.
- **Score = kans × effect** (elk 1–5): laag 1–7, midden 8–14, hoog 15–25. Strategische risico's (uit de contextanalyse) krijgen ★ prioriteit 1, hoge risico's prioriteit 2.
- Bij midden en hoog zijn **maatregelen** nodig. Die leg je vast als actie bij het risico.
- Elk risico wordt **elk jaar herbeoordeeld** (volgende beoordeling = 12 maanden na de vorige). Vanaf 90 dagen vooraf staat het op Mijn werk.
- Bij een grote verandering (nieuwe activiteit, incident, nieuwe wet) beoordeel je het risico direct opnieuw.`,
      },
      {
        title: "Zo beoordeel je een risico opnieuw",
        text: `1. Open het risico via Mijn werk of het register.
2. Kijk naar de acties eronder: zijn de maatregelen uitgevoerd en werken ze?
3. Klik bovenaan op **✎ Wijzigen of herbeoordelen**: het formulier opent boven aan de pagina.
4. Pas aan waar nodig: kans en effect **vóór maatregelen**, en **na maatregelen** (het restrisico), de aanpakstatus en monitoring/KPI.
5. Zet **Laatst beoordeeld** op vandaag en **Volgende beoordeling** op over een jaar.
6. Opslaan. Is er nog iets nodig? Voeg onder **Acties** een nieuwe maatregel toe.`,
        links: [{ href: "/risicos", label: "Risico's en kansen" }],
      },
      {
        title: "Bewijs voor de auditor",
        text: `De auditor wil zien dat risico's een herkomst hebben (context, stakeholders), dat ze beoordeeld zijn, dat er bij hoge risico's maatregelen zijn en dat die zijn uitgevoerd, en dat de beoordeling actueel is (niet ouder dan een jaar).`,
      },
    ],
  },
  {
    id: "doelstellingen",
    title: "Doelstellingen",
    summary: "SMART-doelen stellen en de voortgang elk kwartaal beoordelen.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 en ISO 14001 (6.2) vragen meetbare doelstellingen, met een plan hoe we ze halen, wie verantwoordelijk is, wanneer ze klaar moeten zijn en hoe we de voortgang meten. De CO2-prestatieladder vraagt reductiedoelstellingen (zie CO2).`,
      },
      {
        title: "Wat en wanneer",
        text: `- Een doelstelling is **SMART**: specifiek (wat, waarom en wie is eigenaar), meetbaar (indicator, nulmeting en streefwaarde), acceptabel (draagvlak: met wie is het afgestemd), realistisch (onderbouwing) en tijdgebonden (deadline). De app controleert dat. Op de pagina van een doelstelling staat bovenaan het blok **SMART** met per letter wat er is vastgelegd (een oranje gestippelde letter = nog invullen). Het tabblad **SMART-overzicht** op de pagina Doelstellingen zet alle doelstellingen met hun S, M, A, R en T in één tabel, zoals de dia in de directiebeoordeling; die kun je afdrukken of als Excel of Word downloaden.
- De eigenaar **beoordeelt de voortgang** regelmatig, standaard elke 3 maanden. Vanaf 90 dagen vooraf staat het op Mijn werk.
- Maatregelen om het doel te halen leg je vast als **acties** bij de doelstelling.
- Aan het eind: behaald, deels behaald of niet behaald, met de reden.`,
      },
      {
        title: "In één oogopslag",
        text: `Bovenaan de pagina Doelstellingen zie je hoe alle doelen ervoor staan:
- **Doelenmuur**: per categorie een ring per doelstelling. De ring vult zich met de voortgang (uit de getallen, of het percentage dat je bij de beoordeling invult); kleur en symbool tonen de status (✓ behaald, ↗ op koers, ! aandacht nodig, ↓ achter op schema, ? nog niet beoordeeld). Een gestippelde ring = nog geen voortgang bekend. Wijs een ring aan voor de details, klik om hem te openen.
- **Routekaart**: per doelstelling een balk van start tot deadline (◆), gevuld met de voortgang, en een rode lijn op vandaag. Doelen die doorlopen (bijvoorbeeld "per kwartaal") zijn gestippeld.
- **Op koers?**: voortgang tegen de verstreken tijd. Boven de stippellijn ligt een doel voor op schema; in het oranje of rode vlak loopt het achter, en dan staat het nummer erbij.
Op het dashboard staat dezelfde ring per doelstelling klein bij de kaart Doelstellingen.`,
        links: [{ href: "/doelstellingen", label: "Doelstellingen" }],
      },
      {
        title: "Zo beoordeel je de voortgang",
        text: `1. Open de doelstelling.
2. Vul bij **Voortgang beoordelen** de gemeten waarde in (of het voortgangspercentage). De app stelt een status voor op basis van voortgang en verstreken tijd.
3. Kies de **status**: op koers, aandacht nodig, achter op schema, behaald, deels behaald, niet behaald of vervallen.
4. Bij aandacht nodig, achter op schema of niet behaald: schrijf bij **Toelichting** wat de oorzaak is en wat je gaat doen. Maak zo nodig een extra actie.
5. Klik op **Beoordeling vastleggen**. De volgende beoordeling wordt automatisch gepland.

Een fout gemaakt? Klik bij **Beoordelingen (historie)** achter de beoordeling op **Wijzigen**: pas datum, status, gemeten waarde, percentage of toelichting aan en klik **Opslaan**, of klik **Beoordeling verwijderen**. De status, de laatst gemeten waarde en de volgende beoordeling van de doelstelling worden daarna opnieuw bepaald uit de meest recente beoordeling die overblijft. QHSE kan elke beoordeling wijzigen, de eigenaar alleen de beoordelingen die die zelf heeft vastgelegd. Elke wijziging staat met oud → nieuw in het logboek.`,
        links: [{ href: "/doelstellingen", label: "Doelstellingen" }],
      },
      {
        title: "Bewijs voor de auditor",
        text: `De auditor kijkt of doelstellingen SMART zijn, of de voortgang regelmatig is beoordeeld (de historie van beoordelingen) en of er is bijgestuurd als een doel achterliep.`,
      },
    ],
  },
  {
    id: "audits",
    title: "Interne audits",
    summary: "Het auditprogramma plannen, audits uitvoeren en bevindingen afhandelen.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 en ISO 14001 (9.2), VCA en de BRL's vragen dat we met **interne audits** zelf controleren of het systeem werkt en of we doen wat we hebben afgesproken. Daarvoor is een **auditprogramma** nodig: welke onderdelen worden wanneer geaudit, zodat in een cyclus van 3 jaar alle normeisen en alle onderdelen aan bod komen. Auditors mogen hun eigen werk niet auditen en moeten competent zijn.`,
      },
      {
        title: "Wat en wanneer",
        text: `- QHSE maakt elk jaar (in het vierde kwartaal) de **planning** voor het volgende jaar. "Planning voorstellen" helpt: die verdeelt de audits over de rustigste kwartalen.
- Elke audit heeft een **frequentie** (bijv. jaarlijks of eens per cyclus). Op het auditprogramma zie je per audit: groen = op schema, geel = binnenkort weer aan de beurt, rood = te laat.
- Het tabblad **Normdekking** laat zien of alle normparagrafen in de cyclus getoetst worden. Een GAT moet in een audit worden meegenomen.`,
        links: [
          { href: "/audits/cyclus", label: "Auditprogramma" },
          { href: "/audits/cyclus/normdekking", label: "Normdekking" },
        ],
      },
      {
        title: "Zo voer je een audit uit",
        text: `1. **Voorbereiden**: open de audit. Vul de auditor, auditee en scope in. Kies een checklist (vragenlijst) of vul de checklist per normeis. "Checklist vullen met de gaten" voegt de eisen toe die in de cyclus nog niet getoetst zijn.
2. Klik **Audit starten**.
3. **Uitvoeren**: vul per vraag de conclusie in (voldoet, deels, niet, n.v.t.) en het **auditbewijs**: wat je hebt gezien, gehoord en gelezen. Dat slaat direct op.
   Heeft de vragenlijst kopjes, dan staat elk kopje als een balk met hoeveel vragen al beoordeeld zijn; bij een lange lijst zijn de kopjes ingeklapt. Een vraag zonder kopje staat bij het kopje erboven. Klik op een kopje (of **Alles uitklappen**) om de vragen te tonen; wat je invult blijft gewoon open staan. Een PDF, Excel of Word neemt altijd alle vragen mee, met de ingevulde conclusies.
   De **checklist per norm** staat onder de vragenlijst, per norm ingeklapt als de audit ook een vragenlijst heeft of veel eisen telt: in de kop zie je hoeveel eisen al getoetst zijn. Klik op de norm (of **Alles uitklappen**) om per eis conform, bevinding of n.v.t. in te vullen.
4. Bij **deels** of **niet**: klik **Bevinding vastleggen**. Kies de classificatie: major, minor, observatie of verbeterpunt.
5. **Afronden**: schrijf de conclusie van de audit en klik **Afronden**.`,
        links: [{ href: "/audits", label: "Audits" }],
      },
      {
        title: "Bevindingen afhandelen",
        text: `1. Maak bij de bevinding een **actie**. Bij een major of minor is een **corrigerende maatregel** nodig.
2. De eigenaar van die actie onderzoekt de **oorzaak** en vult die in bij de actie.
3. Als alle acties gereed zijn, zet QHSE de bevinding op **Afgehandeld**. Bij een major of minor kan dat pas als er een corrigerende maatregel met oorzaak is.

Het tabblad **Terugkerende bevindingen** laat zien waar dezelfde soort bevinding terugkomt: een teken dat de maatregel niet effectief was.`,
        links: [{ href: "/audits/cyclus/bevindingen", label: "Terugkerende bevindingen" }],
      },
      {
        title: "Bewijs voor de auditor",
        text: `De externe auditor kijkt naar het auditprogramma (is alles in de cyclus afgedekt, zijn audits op tijd), naar een paar verslagen (is er echt bewijs vastgelegd, niet alleen "ok") en naar de opvolging van bevindingen. Bovenaan een audit staat een signaal als de onafhankelijkheid of competentie van de auditor niet klopt.`,
      },
    ],
  },
  {
    id: "wetgeving",
    title: "Wet- en regelgeving",
    summary: "Wettelijke eisen periodiek toetsen en de naleving aantonen.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 14001 (6.1.3 en 9.1.2) en VCA vragen dat we weten welke wet- en regelgeving voor ons geldt, en dat we **regelmatig controleren of we eraan voldoen**: de evaluatie van de naleving. Het is niet genoeg om een lijst te hebben; we moeten kunnen laten zien wanneer we getoetst hebben, door wie, met welke uitkomst en wat we deden als we niet voldeden.`,
      },
      {
        title: "Wat en wanneer",
        text: `- Elke wettelijke eis heeft een **eigenaar** en een **toetsfrequentie** (standaard elke 12 maanden).
- De eigenaar **toetst** de eis vóór de datum "Volgende toetsing". Vanaf 90 dagen vooraf staat de eis op Mijn werk.
- Is de datum verstreken, dan staat de eis op **Toetsing te laat** (rood op het dashboard en in het register).
- Komt er een nieuwe wet of wijziging bij, dan voegt QHSE die toe aan het register, met eigenaar en frequentie.`,
      },
      {
        title: "Zo toets je een wettelijke eis",
        text: `1. Open de eis via **Mijn werk** of via Wet- en regelgeving (filter op toetsing verlopen).
2. Lees wat de eis vraagt en bij **Bewijslast** wat je moet controleren, bijvoorbeeld een vergunning, keuring, melding of registratie.
3. Controleer of we voldoen: zoek het bewijs op en kijk of het actueel is.
4. Vul onder **Toetsing vastleggen** in:
   - **Datum toetsing**: de dag dat je het controleerde.
   - **Uitkomst**: voldoet, voldoet deels, voldoet niet of niet van toepassing.
   - **Toelichting / bewijs**: wat je hebt bekeken en waar het bewijs staat (bijv. "keuringsrapport 2026 in SharePoint, map Keuringen").
   - **Volgende toetsing**: wordt voorgesteld op basis van de toetsfrequentie.
5. **Voldoet niet**: vul een actie in (wat, eigenaar, deadline). Dat is verplicht. **Voldoet deels**: maak ook een actie als er iets moet gebeuren.
6. **Voldoet** of **n.v.t.**: lopende acties bij de eis kun je in dezelfde stap op Gereed zetten.
7. Klik op **Toetsing opslaan**. De status, "laatst getoetst" en de volgende toetsing worden bijgewerkt.`,
        links: [
          { href: "/wetgeving", label: "Wet- en regelgeving" },
          { href: "/wetgeving?toetsing=verlopen", label: "Toetsingen te laat" },
        ],
      },
      {
        title: "Compliance-audit per vestiging",
        text: `Naast de toetsing per eis kijken we eens per jaar **per vestiging** of de regels in de praktijk worden nageleefd.
1. QHSE plant de audit bij Compliance-audits (vestiging, datum, auditor). De audit krijgt de vragen uit de vragenbank.
2. De auditor klikt **Audit starten**, loopt de vragen langs op de vestiging en geeft per vraag een oordeel met de bevinding.
3. Bij **voldoet niet** maakt de auditor een actie.
4. Klaar? **Audit afronden** (kan pas als alles beoordeeld is en elke "voldoet niet" een actie heeft).

Het oordeel per vestiging verandert de status van de wettelijke eis niet vanzelf. Gebruik het als input bij de volgende toetsing van die eis.`,
        links: [{ href: "/wetgeving/vestigingen", label: "Compliance-audits" }],
      },
      {
        title: "Bewijs voor de auditor",
        text: `De auditor kijkt naar: is het register compleet en actueel, is elke eis op tijd getoetst, staat bij de toetsing wat er bekeken is, en is er bij "voldoet niet" een actie die is uitgevoerd. De historie van toetsingen bij elke eis is dat bewijs. Toetsingen te laat zijn een veelvoorkomende bevinding.`,
      },
    ],
  },
  {
    id: "milieuaspecten",
    title: "Milieuaspecten",
    summary: "Het milieuaspectenregister (MAR) actueel houden.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 14001 (6.1.2) vraagt dat we de milieuaspecten van onze activiteiten kennen (afval, energie, emissies, geluid, bodem), bepalen welke **significant** zijn en daar maatregelen en doelen voor hebben. Ook de levenscyclus van onze producten hoort erbij.`,
      },
      {
        title: "Wat en wanneer",
        text: `- Per aspect: risico = **effect × voorkomen × waarschijnlijkheid**, en een eigen **prioriteit H/M/L**. Prio H of M = significant.
- Wijkt de prioriteit af van het risiconiveau, dan geeft de app een **signaal**: leg dan uit waarom.
- **Elk jaar** het register nalopen, en direct bij een nieuwe activiteit, locatie of wijziging in de wet.
- Voor significante aspecten: een maatregel, doelstelling of actie.`,
      },
      {
        title: "Zo houd je een aspect bij",
        text: `1. Open het aspect.
2. Controleer of de beoordeling (effect, voorkomen, waarschijnlijkheid) nog klopt en of de voorzieningen/beheersmaatregelen actueel zijn.
3. Klik bovenaan op **✎ Wijzigen of beoordelen**, pas zo nodig de prioriteit aan en klik **Opslaan en opnieuw bepalen**.
4. Is er iets nodig? Voeg een actie toe.`,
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
    summary: "Verbruik bijhouden, footprint, plan van aanpak en het jaarverslag.",
    sections: [
      {
        title: "Waarom",
        text: `De CO2-prestatieladder vraagt dat we weten hoeveel CO2 we uitstoten (de **footprint**, scope 1, 2 en zakelijk reizen), dat we **reductiedoelstellingen** en een **plan van aanpak** hebben, dat we de voortgang volgen en er intern en extern over communiceren (het **jaarverslag**).

De eisen in [Normenbeheer](/normen) volgen handboek 4.0: **deel 1** (het energie- en CO2-managementsysteem, paragraaf 4 t/m 10) geldt voor elke trede, **deel 2** heeft per trede eigen eisen per invalshoek A t/m D (nummer 1.A.1 = trede 1, invalshoek A, eis 1). Rouwmaat certificeert op **trede 1**; eisen van een hogere trede (2.A.1 enz.) staan op n.v.t. en tellen niet mee. De eisen over CO2-Prestatieladderprojecten (projecten met gunningvoordeel) gelden alleen als we zo'n project hebben: zolang dat niet zo is, staan ze op n.v.t. Krijgen we zo'n project, zet dan op [CO2 → Instellingen](/co2/instellingen) "Wel projecten" aan; de projecteisen gelden dan weer.

Deel 1 vraagt grotendeels hetzelfde als ISO 14001 (leiderschap, beleid, risico's en kansen, middelen, interne audit, directiebeoordeling, afwijkingen). Daarom telt **bewijs bij de gelijke ISO 14001-paragraaf ook voor de CO2-eis**: je hoeft het niet twee keer te koppelen. Bij zo'n eis staat "Gelijk aan ISO 14001 …". CO2-eigen eisen (omvang, SKAO-pagina, datakwaliteitsmanagementplan, emissiefactoren, basisjaar, sleutelpersonen) koppel je zelf.`,
      },
      {
        title: "Wat en wanneer",
        text: `- **Verbruik** (diesel, benzine, gas, elektriciteit, enz.) invoeren zodra de gegevens er zijn, liefst per maand of per kwartaal, en uiterlijk na afloop van het jaar compleet.
- **Emissiefactoren** elk jaar controleren op CO2emissiefactoren.nl (QHSE).
- Na het jaar: **footprint controleren** (Controle datakwaliteit), **voortgang** op de doelstelling bekijken, het **plan van aanpak** bijwerken (maatregelen uitgevoerd? nieuwe maatregelen?) en het **jaarverslag vaststellen**.`,
      },
      {
        title: "Zo houd je het bij",
        text: `1. **Verbruik invoeren**: CO2 → Verbruik → energiedrager, hoeveelheid en periode (begin en eind). De footprint rekent direct mee.
2. **Controleren**: op de emissie-inventaris staan de controles op datakwaliteit, bijvoorbeeld ontbrekende maanden of grote verschillen met vorig jaar. Los die op of leg uit waarom.
3. **Maatregelen**: de maatregelen in het plan van aanpak zijn acties met bron CO2-reductie. Zet ze op gereed als ze zijn uitgevoerd.
4. **Jaarverslag**: werk de teksten bij in het verslag ("Tekst bewerken"). Cijfers en grafieken vullen zich zelf. QHSE of directie klikt **Vaststellen**: dan wordt een vaste versie bewaard.

Het tabblad **Berekening** laat de auditor stap voor stap zien hoe elk getal tot stand komt.`,
        links: [
          { href: "/co2/verbruik", label: "Verbruik" },
          { href: "/co2/inventaris", label: "Emissie-inventaris" },
          { href: "/co2/plan", label: "Plan van aanpak" },
          { href: "/co2/rapportage", label: "Jaarverslag" },
        ],
      },
    ],
  },
  {
    id: "meldingen",
    title: "Meldingen",
    summary: "Ongevallen, incidenten, klachten en afwijkingen melden, onderzoeken en afsluiten.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 en ISO 14001 (10.2) en VCA vragen dat we afwijkingen, klachten, ongevallen en incidenten registreren, de **oorzaak onderzoeken**, maatregelen nemen zodat het niet opnieuw gebeurt, en controleren of die maatregelen **effectief** zijn. Het proces "Afwijkingen en corrigerende maatregelen" beschrijft de stappen en termijnen.`,
        links: [{ href: "/processen", label: "Processen" }],
      },
      {
        title: "Melden",
        text: `**Iedereen mag melden**, en liever een melding te veel dan te weinig. Een bijna-ongeval of onveilige situatie melden voorkomt een ongeval.
1. Ga naar Meldingen en kies het soort melding.
2. Beschrijf **wat er is gebeurd**, waar en wanneer.
3. Vul de **directe maatregel / correctie** in: wat je meteen hebt gedaan om het op te lossen of veilig te maken.
4. Bij een ongeval: letsel, verzuim en of het **meldplichtig** is (ernstig letsel moet direct bij de Arbeidsinspectie gemeld worden).`,
        links: [{ href: "/meldingen", label: "Meldingen" }],
      },
      {
        title: "Afhandelen",
        text: `1. QHSE of de behandelaar klikt **In behandeling nemen**. Is de melding niet terecht, dan **Afwijzen** met een toelichting.
2. Doe de **oorzaakanalyse**: waarom kon dit gebeuren? Vraag een paar keer door ("waarom?") tot je bij de echte oorzaak komt, niet alleen "niet opgelet".
3. Maak **acties**: een correctie om het nu op te lossen, en een **corrigerende maatregel** die de oorzaak wegneemt.
4. Als de acties klaar zijn en er wat tijd overheen is gegaan: controleer of het gewerkt heeft en vul **Effectiviteit** in. Is het niet effectief, ga dan terug naar de oorzaakanalyse.
5. **Melding afsluiten**. Dat kan pas als alle acties gereed zijn en (behalve bij een verbetervoorstel) de oorzaak en de effectiviteit zijn ingevuld.`,
      },
      {
        title: "Bewijs voor de auditor",
        text: `De auditor kijkt naar een paar meldingen: is de oorzaak echt onderzocht, past de maatregel bij de oorzaak, is de effectiviteit gecontroleerd en zijn de termijnen gehaald? Ook trends tellen: komen dezelfde soort meldingen steeds terug?`,
      },
    ],
  },
  {
    id: "leveranciers",
    title: "Leveranciers",
    summary: "De jaarlijkse beoordeling van kritische leveranciers en onderaannemers.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 (8.4), ISO 14001 en VCA vragen dat we leveranciers en onderaannemers die invloed hebben op onze kwaliteit, milieu of veiligheid **selecteren, beoordelen en opnieuw beoordelen**, en dat we actie nemen als ze niet goed presteren.`,
      },
      {
        title: "Wat en wanneer",
        text: `- **Elk jaar** een beoordelingsronde voor alle **kritische** leveranciers en onderaannemers, vrijgegeven vóór 31 december.
- **Certificaten** (VCA, ISO) bijhouden met de geldigheidsdatum; het dashboard waarschuwt 60 dagen voordat ze verlopen.
- Bij een voorwaardelijk of afgekeurd oordeel: een **verbeteractie**.`,
      },
      {
        title: "Zo verloopt de beoordeling",
        text: `1. QHSE opent de **ronde** bij Rondes. Elke actieve kritische leverancier krijgt een conceptbeoordeling.
2. QHSE wijst per leverancier een **beoordelaar** aan (iemand die er dagelijks mee werkt). De beoordeling komt op diens Mijn werk.
3. De beoordelaar geeft per vraag **G** (goed), **M** (matig), **S** (slecht) of n.v.t. Bij M en S is een toelichting verplicht. Het aantal klachten en incidenten uit Meldingen staat als hulp bij de vraag.
4. De beoordelaar klikt **Indienen**.
5. QHSE controleert het voorgestelde eindoordeel, past het zo nodig aan (met reden) en klikt **Vrijgeven**. Bij voorwaardelijk of afgekeurd is een verbeteractie verplicht.

Veiligheidsvragen vervallen bij een geldig VCA-certificaat.`,
        links: [
          { href: "/leveranciers", label: "Beoordelingen" },
          { href: "/leveranciers/register", label: "Leveranciersregister" },
        ],
      },
    ],
  },
  {
    id: "acties",
    title: "Actielijst",
    summary: "Acties uitvoeren, afsluiten en de effectiviteit controleren.",
    sections: [
      {
        title: "Waarom",
        text: `Alles wat beter moet, komt uiteindelijk uit op een actie: uit audits, meldingen, toetsingen, risico's, doelstellingen, leveranciers, CO2 en de directiebeoordeling. De actielijst laat zien dat we dingen ook echt **afmaken**. Open acties die ver over hun deadline zijn, zijn voor een auditor een teken dat het systeem niet werkt.`,
      },
      {
        title: "Correctie of corrigerende maatregel?",
        text: `- Een **correctie** lost het probleem nu op (de schade herstellen, het lek dichten).
- Een **corrigerende maatregel** neemt de **oorzaak** weg, zodat het niet opnieuw gebeurt (de werkwijze aanpassen, een instructie geven).

Bij een corrigerende maatregel moet de oorzaak zijn ingevuld voordat hij op Gereed kan. Bij het aanmaken hoeft dat nog niet; vaak weet je de oorzaak dan nog niet.`,
      },
      {
        title: "Zo werk je een actie af",
        text: `1. Open de actie via Mijn werk of de actielijst. Bij de herkomst zie je waar hij vandaan komt.
2. Klik **Start uitvoering** als je begint.
3. Bij een corrigerende maatregel: vul de **oorzaak** in en klik **Oorzaak opslaan**.
4. Klaar? Klik **Gereed melden** en beschrijf bij **Resultaat / evaluatie** wat er gedaan is.
5. Na een tijdje controleert QHSE of de eigenaar of het gewerkt heeft: **Effectiviteit gecontroleerd op** en **Uitkomst controle effectiviteit** in het wijzigformulier.

Lukt de deadline niet? Pas de deadline aan met een reden, in plaats van de actie te laten verlopen.`,
        links: [
          { href: "/acties", label: "Actielijst" },
          { href: "/acties?tab=audit", label: "Auditbevindingen" },
        ],
      },
      {
        title: "Meerdere acties tegelijk wijzigen",
        text: `Na een audit of directiebeoordeling wil je vaak een hele reeks acties dezelfde eigenaar of deadline geven. Dat hoeft niet één voor één.

1. Filter de actielijst zo dat je de acties ziet die je wilt wijzigen (bijv. bron Audit of status Lopend).
2. Zet een **vinkje** voor de acties. Met het vinkje in de kop of **alles** kies je alle getoonde acties.
3. Kies in de balk boven de lijst wat er verandert: **Eigenaar**, **Deadline** (of **weghalen**), **Status** en/of **Prioriteit**. Wat op "niet wijzigen" blijft staan, blijft zoals het was.
4. Klik **Toepassen op … acties**. Je ziet direct hoeveel acties zijn gewijzigd.

Een corrigerende maatregel zonder oorzaak gaat niet op Gereed; die wordt overgeslagen en genoemd in de melding. QHSE kan alle acties zo wijzigen, anderen alleen hun eigen acties (alleen die hebben een vinkje). Elke wijziging staat per actie in het logboek.`,
        links: [{ href: "/acties", label: "Actielijst" }],
      },
    ],
  },
  {
    id: "directiebeoordeling",
    title: "Directiebeoordeling",
    summary: "Eens per jaar beoordeelt de directie het hele systeem.",
    sections: [
      {
        title: "Waarom",
        text: `ISO 9001 en ISO 14001 (9.3), VCA en de CO2-prestatieladder vragen dat de directie **minstens eens per jaar** beoordeelt of het managementsysteem werkt en **besluiten** neemt: wat moet er anders, welke middelen zijn nodig, welke doelen stellen we.`,
      },
      {
        title: "Zo verloopt het",
        text: `1. QHSE maakt onder het tabblad **Nieuwe directiebeoordeling** een nieuwe aan op basis van die van vorig jaar.
2. **Cijfers bijwerken uit IMS** vult kengetallen, tabellen en grafieken: acties, meldingen, audits, wetgeving, doelstellingen, leveranciers en CO2.
3. QHSE schrijft per onderwerp de analyse; in de vergadering vult de directie het **oordeel** en de **besluiten** in.
4. Besluiten worden **acties** (Actie aanmaken).
5. Directie of QHSE klikt **Vaststellen**. Met "PowerPoint" maak je de presentatie.`,
        links: [{ href: "/directiebeoordeling", label: "Directiebeoordeling" }],
      },
      {
        title: "Overzicht en bestanden in SharePoint",
        text: `Op **Directiebeoordeling**, tabblad **Overzicht**, staat het overzicht van alle beoordelingen per jaar: datum van de vergadering, status, de **bestanden in SharePoint**, of er dia's in het IMS zijn en hoeveel acties nog open staan.

- Aanmaken gebeurt op een apart tabblad, **Nieuwe directiebeoordeling**, zodat het overzicht rustig blijft.
- Bij elke beoordeling horen **meerdere bestanden**: presentatie, notulen, verslag, actielijst, bijlagen. Welke soorten er zijn (en in welke volgorde) stelt QHSE in onder [Stamgegevens → Keuzelijsten](/beheer/keuzelijsten) bij "Soort bestand"; hernoemen werkt door in de bestaande bestanden. Open de beoordeling, kies onder **Bestanden in SharePoint** de soort en vul de link in (in SharePoint: Delen → Link kopiëren) en klik op **Bestand toevoegen**. Zonder titel neemt het IMS de bestandsnaam. Soort, titel en link wijzig je direct in de lijst; ✕ haalt alleen de link weg, het bestand in SharePoint blijft.
- Bestanden kun je ook na het vaststellen nog toevoegen, bijvoorbeeld de notulen.
- Een **concept** dat je niet meer nodig hebt, verwijder je met **Verwijderen** in het overzicht (onder 'Concept') of met **Concept verwijderen** bovenaan de beoordeling. De bestanden in SharePoint blijven bestaan; acties blijven in de actielijst. Een vastgestelde beoordeling is bewijs en kun je niet verwijderen (eerst de vaststelling intrekken).
- Een beoordeling die alleen in SharePoint staat (bijvoorbeeld van eerdere jaren) leg je vast op het tabblad **Nieuwe directiebeoordeling** met **Directiebeoordeling vastleggen die in SharePoint staat**: titel, jaar, datum, vastgesteld en het eerste bestand. Daarna voeg je de overige bestanden toe.

**Bewijs voor de auditor**: het overzicht toont per jaar dat de beoordeling is gehouden en vastgesteld, met de stukken in SharePoint en de acties die eruit voortkomen.`,
        links: [{ href: "/directiebeoordeling", label: "Directiebeoordeling" }],
      },
    ],
  },
  {
    id: "stamgegevens",
    title: "Stamgegevens en gebruikers (QHSE)",
    summary: "Vestigingen, bedrijfsonderdelen, gebruikers, rollen en rechten, keuzelijsten, revisietermijn documenten en het logboek.",
    sections: [
      {
        title: "Basisgegevens",
        text: `Bij Stamgegevens beheert QHSE de vestigingen, bedrijfsonderdelen, functies en de **keuzelijsten** (bijvoorbeeld de categorie ongeval of het thema van een risico). Hernoem je een keuze, dan werkt dat door in alle records.

Bij **Documenten** stelt QHSE de **revisietermijn** in: hoe vaak een document herzien moet worden (standaard 12 maanden). De volgende revisie van een document = de revisiedatum (laatst herzien) plus deze termijn.`,
        links: [
          { href: "/beheer", label: "Stamgegevens" },
          { href: "/beheer/keuzelijsten", label: "Keuzelijsten" },
          { href: "/beheer/documenten", label: "Revisietermijn documenten" },
        ],
      },
      {
        title: "Gebruikers",
        text: `- **Nieuwe collega**: voeg de persoon toe met naam, e-mail, rol en functie, zodat hij eigenaar of beoordelaar kan zijn. Stuur een **uitnodiging** om een wachtwoord in te stellen.
- **Wachtwoord vergeten**: stuur een nieuwe wachtwoordlink.
- **Externe auditor**: rol Auditor (alleen lezen) en een vast wachtwoord; trek het wachtwoord na de audit in.
- **Collega uit dienst**: zet de persoon op **niet actief** en geef zijn acties, eisen en risico's een nieuwe eigenaar.
- **Eigen afdeling**: vink bij de persoon een of meer **bedrijfsonderdelen** aan. De actielijst, risico's, wet- en regelgeving, doelstellingen en meldingen tonen hem dan standaard alleen die onderdelen plus wat bedrijfsbreed is (een blauwe melding boven de filters). Met **Alles tonen** ziet hij alles; het filter Bedrijfsonderdeel kan hij ook zelf aanpassen. Niets aangevinkt = altijd alles.`,
        links: [{ href: "/beheer/gebruikers", label: "Gebruikers" }],
      },
      {
        title: "Rollen en rechten",
        text: `Iedere gebruiker heeft één **rol**. Die bepaalt wat iemand in het IMS ziet en mag. Er zijn vier vaste rollen (QHSE, Directie, Middenkader en Auditor) en QHSE kan zelf **eigen rollen** toevoegen, bijvoorbeeld 'Interne auditor' of 'Projectleider'. Een **functie** (bijvoorbeeld uitvoerder) is iets anders: die staat in de RACI van de processen en geeft geen rechten. **Eigenaar** ben je van een actie, risico, wettelijke eis of doelstelling; rechten met 'eigen' gelden voor wat je eigenaar bent.

**Wat een rol mag** — bij Rollen en rechten zet QHSE per rol en per onderdeel twee dingen aan of uit:
- **Onderdeel tonen**: staat het uit, dan ziet die rol het onderdeel niet in het menu, op het dashboard en in Mijn werk, en geven de pagina's 'Geen toegang'. Zo laat je bijvoorbeeld de auditor alleen de onderdelen zien die bij zijn audit horen.
- **Rechten**: bijvoorbeeld 'Melden', 'Eigen wettelijke eisen toetsen' of 'Alle acties wijzigen'.

Klik op **Opslaan**. Gele vakjes wijken af van de standaard; met **Vaste rollen naar standaard** zet je QHSE, Directie, Middenkader en Auditor terug (eigen rollen blijven zoals ze zijn).

**Zo voeg je een eigen rol toe**
1. Klik bij Eigen rollen op **+ Rol toevoegen**.
2. Geef een naam en eventueel een omschrijving. Vink **Alleen lezen** aan als de rol nooit iets mag wijzigen (zoals een auditor).
3. Kies bij **Begin met de rechten van** een bestaande rol om van te kopiëren, of 'Niets'.
4. Klik op **Rol toevoegen**. De rol krijgt een eigen kolom in de tabel: zet daar de onderdelen en rechten goed en klik op Opslaan.
5. Geef de rol aan de personen bij **Gebruikers** (keuzelijst Rol, onder 'Eigen rollen').

Met **✎ Wijzigen** pas je de naam, omschrijving of 'alleen lezen' aan; met ▲▼ verplaats je de kolom. Een rol kan pas weg (✕) als niemand hem meer heeft.

**Bekijk als rol**: controleer je instellingen zonder testaccount. Klik bij **Bekijk als rol** op een rol; je ziet het IMS dan zoals die rol het ziet (menu, pagina's, knoppen, verborgen onderdelen). Tijdens het voorbeeld kun je niets wijzigen. Met **Voorbeeld stoppen** in de paarse balk bovenaan ben je weer jezelf; na 8 uur stopt het vanzelf. 'Eigen' acties en risico's zijn in het voorbeeld die van jezelf.

**Vast**: QHSE ziet en mag altijd alles, zodat niemand zichzelf kan buitensluiten. Een rol die alleen leest kan nooit iets wijzigen; je kunt wel onderdelen uitzetten en leesrechten (zoals het logboek) geven. Met de Microsoft 365-login heeft iemand met een eigen rol nog steeds een IMS-groep in Entra ID nodig om in te loggen. Elke wijziging staat in het logboek.`,
        links: [
          { href: "/beheer/rechten", label: "Rollen en rechten" },
          { href: "/beheer/gebruikers", label: "Gebruikers" },
        ],
      },
      {
        title: "Logboek",
        text: `In het logboek staat elke wijziging, inlog en elk bekeken detail, met wie en wanneer. Ook de auditor kan het logboek inzien.`,
        links: [{ href: "/beheer/logboek", label: "Logboek" }],
      },
    ],
  },
  {
    id: "inrichting",
    title: "Eerste inrichting: gegevens inlezen",
    summary: "Bestaande Excel-registers eenmalig overzetten.",
    sections: [
      {
        title: "Inlezen uit Excel",
        text: `Bij de start van het IMS zijn de bestaande registers uit Excel ingelezen. Daarna houd je alles in de app bij en is inlezen niet meer nodig. Moet er later toch een groot bestand in (bijvoorbeeld een nieuw register of het CO2-dashboard), gebruik dan de knop **Importeren** of **Inlezen** bij het onderdeel:
1. Kies het bestand en het tabblad. De app stelt voor welke kolom bij welk veld hoort.
2. Bekijk het voorbeeld en klik op Importeren.

Bestaande regels worden bijgewerkt op nummer, lege cellen wissen niets en opnieuw inlezen maakt niets dubbel. Een lijst **doelstellingen** (bijvoorbeeld uit de directiebeoordeling) kan in één keer SMART worden ingelezen met **Doelstellingen → Importeren uit Excel**: naast doelstelling, indicator, nulmeting, streefwaarde, eigenaar en termijn ook de toelichting (S), nulmeting en streefwaarde als getal met eenheid, afgestemd met (A), onderbouwing haalbaarheid (R), startdatum, hoe vaak beoordelen, normen en bedrijfsonderdeel. Lees bij een eerste vulling eerst de vestigingen in, dan risico's en kansen, wet- en regelgeving, auditvragen en als laatste de milieuaspecten: ze verwijzen naar elkaar.`,
      },
      {
        title: "Relatiematrix inlezen",
        text: `Een bestaande relatiematrix uit Excel (normeisen als regels, de hoofdstukken en documenten van het handboek als kolommen, een x waar een document een eis afdekt) zet je over met **Normenbeheer → Relatiematrix → Relatiematrix uit Excel inlezen**. Kies het bestand (of plak de cellen), bekijk het voorbeeld, controleer de norm en klik op **Inlezen**.

Paragrafen die de norm nog niet heeft, worden normeisen. Alle kolommen worden overgenomen, ook zonder kruisje: een kolom met een nummer als 1.2 of B.4 (zonder kruisjes) wordt een hoofdstuk van het handboek, de rest documenten — wil je dat niet, zet dan het vinkje "Kolommen met een nummer van twee delen … als hoofdstuk herkennen" uit, dan wordt elke kolom een document (de kolom "Niet van toepassing" zet eisen op n.v.t.). Bestaande documenten worden herkend op nummer en titel (ook als de titel het nummer of een bestandsnaam als ".docx" bevat); bij twijfel maakt het IMS een nieuw document zonder link, dat je daarna in de matrix met een klik op de kolomkop aan het bestaande document koppelt. Met "Handboekindeling overnemen" krijgen de kolommen de volgorde en hoofdstukken uit het bestand. Een dubbel paragraafnummer wordt gemeld. Vink je "Koppelingen … die niet in het bestand staan weghalen" aan, dan wordt de matrix in het IMS gelijk aan het bestand; anders worden alleen kruisjes toegevoegd.`,
        links: [{ href: "/normen/relatiematrix", label: "Relatiematrix" }],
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
          return {
            ...s,
            title: e?.title || s.title,
            text: e ? e.text : s.text,
            images: s.images ?? MANUAL_IMAGES[key],
            key,
            custom: false,
            edited: !!e,
            hidden: hidden.has(key),
          };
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
