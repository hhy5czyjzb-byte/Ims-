/** Foto's van het CO2-jaarverslag: plekken en koppelingen (zonder database, dus ook bruikbaar in de browser). */

/** Koppeling foto-plek → afbeelding (ReviewImage met role "report"), in AppSetting `co2.report.images`. */
export const REPORT_IMAGES_KEY = "co2.report.images";

/**
 * Plekken voor foto's. Alleen voorblad, handtekening en slotpagina zijn nog vaste plekken (`REPORT_FIXED_PHOTOS`, daar staat
 * geen tekst); alle andere foto's staan ín de tekst van het onderdeel, net als bij de contextanalyse. De overige plekken
 * blijven hier staan om oudere koppelingen en tekstenbestanden te kunnen omzetten (`mergeSlotPhotos`).
 */
export const REPORT_PHOTO_SLOTS = [
  { key: "cover", label: "Voorblad" },
  { key: "readingGuide", label: "Leeswijzer" },
  { key: "statement", label: "Management statement (directie)" },
  { key: "signature", label: "Handtekening (PNG met doorzichtige achtergrond)" },
  { key: "organisation", label: "Organisatiebeschrijving" },
  { key: "boundary", label: "Organisatiegrens" },
  { key: "legalRisk", label: "Wetgeving en risicobeheer" },
  { key: "projects", label: "CO2-prestatieladder projecten" },
  { key: "energyReview", label: "Energiebeoordeling" },
  { key: "truckText", label: "Vrachtwagenpark" },
  { key: "fleetText", label: "Wagenpark" },
  { key: "flexibility", label: "Flexibiliteit van het energiesysteem" },
  { key: "strategy", label: "Algemene uitleg strategie" },
  { key: "shortTermStrategy", label: "Korte termijn strategie" },
  { key: "justification", label: "Verantwoording doelstellingen" },
  { key: "peers", label: "Vergelijking met sectorgenoten" },
  { key: "keyPersons", label: "Sleutelpersonen" },
  { key: "support", label: "Ondersteuning" },
  { key: "communication", label: "Communicatieplan" },
  { key: "collaboration", label: "Kennis- en samenwerkingsbehoeftes" },
  { key: "partnersText", label: "Samenwerkingsverbanden" },
  { key: "closing", label: "Slotpagina" },
  { key: "maatregel1", label: "Maatregel 1 — gebruik [foto:maatregel1] in een tekst", inline: true },
  { key: "maatregel2", label: "Maatregel 2 — [foto:maatregel2]", inline: true },
  { key: "maatregel3", label: "Maatregel 3 — [foto:maatregel3]", inline: true },
  { key: "maatregel4", label: "Maatregel 4 — [foto:maatregel4]", inline: true },
  { key: "maatregel5", label: "Maatregel 5 — [foto:maatregel5]", inline: true },
] as const;
export type ReportPhotoSlot = (typeof REPORT_PHOTO_SLOTS)[number]["key"];
export const isPhotoSlot = (k: string): k is ReportPhotoSlot => REPORT_PHOTO_SLOTS.some((s) => s.key === k);
export type ReportImages = Partial<Record<ReportPhotoSlot, string>>;

export function parseReportImages(value: string | null | undefined): ReportImages {
  const out: ReportImages = {};
  try {
    const obj = value ? JSON.parse(value) : {};
    for (const [k, v] of Object.entries(obj ?? {})) if (isPhotoSlot(k) && typeof v === "string" && /^[0-9a-f-]{36}$/.test(v)) out[k] = v;
  } catch {
    /* leeg */
  }
  return out;
}

export const reportImageUrl = (id: string) => `/co2/rapportage/afbeelding/${id}`;

/** Vaste foto's (zonder tekst eromheen): voorblad, handtekening, slotpagina. */
export const REPORT_FIXED_PHOTOS = ["cover", "signature", "closing"] as const;
export type FixedPhoto = (typeof REPORT_FIXED_PHOTOS)[number];
export const isFixedPhoto = (k: string): k is FixedPhoto => (REPORT_FIXED_PHOTOS as readonly string[]).includes(k);

// ── Figuren van de app in het jaarverslag (PDCA, grafieken): grootte, plaats, verbergen ──

/** Instellingen per figuur in AppSetting `co2.report.figures`. */
export const REPORT_FIGURES_KEY = "co2.report.figures";

export const REPORT_FIGURES = [
  { key: "pdca", label: "PDCA-cirkel", defaultSize: "sm" },
  { key: "footprintDonut", label: "Taartgrafiek CO2-footprint", defaultSize: "lg" },
  { key: "energyDonut", label: "Taartgrafiek energiebalans (figuur M2)", defaultSize: "lg" },
  { key: "fuelChart", label: "Grafiek brandstofverbruik per jaar", defaultSize: "lg" },
  { key: "fleetV1", label: "Figuur V1 (milieuclassificaties)", defaultSize: "lg" },
  { key: "fleetV3", label: "Figuur V3 (brandstoftypes)", defaultSize: "lg" },
] as const;
export type FigureKey = (typeof REPORT_FIGURES)[number]["key"];
export const isFigureKey = (k: string): k is FigureKey => REPORT_FIGURES.some((f) => f.key === k);

export const FIGURE_SIZES = ["sm", "md", "lg"] as const;
export const FIGURE_ALIGNS = ["left", "center", "right"] as const;
export type FigureSize = (typeof FIGURE_SIZES)[number];
export type FigureAlign = (typeof FIGURE_ALIGNS)[number];
/** `image` = eigen afbeelding in plaats van de figuur van de app (id van een ReviewImage). */
export type FigureSetting = { size?: FigureSize; align?: FigureAlign; hidden?: boolean; image?: string };
export type ReportFigures = Partial<Record<FigureKey, FigureSetting>>;

/** Instellingen lezen; onbekende figuren of waarden vallen weg. */
export function parseReportFigures(value: string | null | undefined): ReportFigures {
  const out: ReportFigures = {};
  try {
    const obj = value ? JSON.parse(value) : {};
    for (const [k, v] of Object.entries(obj ?? {})) {
      if (!isFigureKey(k) || !v || typeof v !== "object") continue;
      const s = v as Record<string, unknown>;
      const set: FigureSetting = {};
      if (FIGURE_SIZES.includes(s.size as FigureSize)) set.size = s.size as FigureSize;
      if (FIGURE_ALIGNS.includes(s.align as FigureAlign)) set.align = s.align as FigureAlign;
      if (s.hidden === true) set.hidden = true;
      if (typeof s.image === "string" && /^[0-9a-f-]{36}$/.test(s.image)) set.image = s.image;
      out[k] = set;
    }
  } catch {
    /* leeg */
  }
  return out;
}

/** Instelling van één figuur, met de standaardgrootte van die figuur en standaard in het midden. */
export function figureSetting(figs: ReportFigures, key: FigureKey): { size: FigureSize; align: FigureAlign; hidden: boolean; image: string | null } {
  const def = REPORT_FIGURES.find((f) => f.key === key)!.defaultSize;
  const s = figs[key] ?? {};
  return { size: s.size ?? def, align: s.align ?? "center", hidden: s.hidden ?? false, image: s.image ?? null };
}
