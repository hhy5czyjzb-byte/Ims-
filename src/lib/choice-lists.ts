/**
 * Keuzelijsten die QHSE in Stamgegevens zelf beheert (toevoegen, hernoemen, volgorde, verbergen). De gekozen waarde
 * wordt als tekst bij het record opgeslagen; hernoemen werkt door in de bestaande records. Zonder opties in de database
 * gelden de standaardwaarden hieronder (de seed zet ze één keer in de database).
 *
 * `mode`: "select" = alleen kiezen uit de lijst; "suggest" = kiezen of zelf typen (voorstellen uit de lijst).
 */

export type ChoiceListKey =
  | "accidentCategory"
  | "injury"
  | "rootCauseMethod"
  | "causeCategory"
  | "riskOrigin"
  | "riskTheme"
  | "legalTheme"
  | "regulationType"
  | "locationKind"
  | "reviewDocumentKind";

export type ChoiceListDef = {
  key: ChoiceListKey;
  title: string;
  group: string;
  usedIn: string;
  mode: "select" | "suggest";
  defaults: readonly string[];
};

export const CHOICE_LISTS: readonly ChoiceListDef[] = [
  {
    key: "accidentCategory",
    title: "Categorie ongeval",
    group: "Meldingen",
    usedIn: "Melding van de soort ongeval: soort voorval (registratie, filter en analyse)",
    mode: "select",
    defaults: [
      "Val van hoogte",
      "Struikelen, uitglijden of vallen",
      "Geraakt door vallend of bewegend voorwerp",
      "Beknelling",
      "Snij-, steek- of schaafwond",
      "Aanrijding / verkeer",
      "Machine, materieel of gereedschap",
      "Tillen / overbelasting",
      "Gevaarlijke stoffen (incl. asbest, stof)",
      "Brand of explosie",
      "Elektriciteit",
      "Oog- of gehoorletsel",
      "Overig",
    ],
  },
  {
    key: "injury",
    title: "Letsel",
    group: "Meldingen",
    usedIn: "Melding bij ongeval of letsel ('Fataal (dodelijk)' is een apart vinkje en altijd meldplichtig)",
    mode: "select",
    defaults: ["Geen letsel", "EHBO", "Medische behandeling", "Verzuim", "Blijvend letsel"],
  },
  {
    key: "rootCauseMethod",
    title: "Methode oorzaakanalyse",
    group: "Meldingen",
    usedIn: "Oorzaakanalyse van een melding",
    mode: "suggest",
    defaults: ["5x waarom", "Visgraat (Ishikawa)", "Tripod Beta", "Gesprek / interview"],
  },
  {
    key: "causeCategory",
    title: "Oorzaakcategorie",
    group: "Meldingen",
    usedIn: "Oorzaakanalyse van een melding",
    mode: "suggest",
    defaults: ["Mens / gedrag", "Materieel / middelen", "Methode / werkwijze", "Omgeving", "Organisatie / communicatie", "Leverancier / onderaannemer"],
  },
  {
    key: "riskOrigin",
    title: "Herkomst",
    group: "Risico's en kansen",
    usedIn: "Herkomst van een risico of kans",
    mode: "suggest",
    defaults: ["Contextanalyse", "Aanvullend"],
  },
  { key: "riskTheme", title: "Thema", group: "Risico's en kansen", usedIn: "Thema van een risico of kans", mode: "suggest", defaults: [] },
  { key: "legalTheme", title: "Thema", group: "Wet- en regelgeving", usedIn: "Thema van een wettelijke eis", mode: "suggest", defaults: [] },
  {
    key: "regulationType",
    title: "Soort regelgeving",
    group: "Wet- en regelgeving",
    usedIn: "Soort regelgeving van een wettelijke eis",
    mode: "suggest",
    defaults: ["Wet", "Besluit", "Regeling", "Verordening", "Vergunning", "Norm"],
  },
  {
    key: "locationKind",
    title: "Soort vestiging",
    group: "Stamgegevens",
    usedIn: "Soort van een vestiging",
    mode: "suggest",
    defaults: ["Hoofdkantoor", "Vestiging", "Betoncentrale", "Prefabfabriek", "Werkplaats", "Depot / opslag", "Recyclinglocatie", "Kantoor", "Overig"],
  },
  {
    key: "reviewDocumentKind",
    title: "Soort bestand",
    group: "Directiebeoordeling",
    usedIn: "Bestanden in SharePoint bij een directiebeoordeling (presentatie, notulen, …); de volgorde is ook de volgorde in de lijst",
    mode: "suggest",
    defaults: ["Presentatie", "Notulen", "Verslag", "Actielijst", "Bijlage", "Overig"],
  },
];

export const choiceListDef = (key: string) => CHOICE_LISTS.find((l) => l.key === key);
export const isChoiceListKey = (key: string): key is ChoiceListKey => CHOICE_LISTS.some((l) => l.key === key);

/** Keuzes voor een formulier: de actieve opties, plus de huidige waarde als die (nog) niet in de lijst staat. */
export function choicesWithCurrent(options: readonly string[], current: string | null | undefined): string[] {
  return current && !options.includes(current) ? [...options, current] : [...options];
}
