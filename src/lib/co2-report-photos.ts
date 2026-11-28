/** Foto's van het CO2-jaarverslag: plekken en koppelingen (zonder database, dus ook bruikbaar in de browser). */

/** Koppeling foto-plek → afbeelding (ReviewImage met role "report"), in AppSetting `co2.report.images`. */
export const REPORT_IMAGES_KEY = "co2.report.images";

/** Plekken voor foto's in het jaarverslag (zoals in het verslag trede 1). `inline` = te gebruiken met [foto:…] in een tekst. */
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
