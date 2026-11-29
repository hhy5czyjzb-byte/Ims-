import { sanitizeContextHtml } from "@/lib/context-import";
import { richBlocks, type ReportTexts } from "@/lib/co2-report";
import { reportImageUrl, type ReportImages } from "@/lib/co2-report-photos";

/**
 * Teksten van het CO2-jaarverslag als opgemaakte tekst (HTML), bewerkbaar met dezelfde teksteditor als de
 * contextanalyse. Oudere teksten (en de standaardvulling) staan in eenvoudige opmaak (`richBlocks`); die worden bij
 * het bewerken omgezet met `richToHtml`. Tonen kan beide.
 */

/** Velden met opgemaakte tekst (de overige zijn korte velden of lijsten: voorblad, datum, naam, PDCA, subdoelen, partners). */
export const RICH_FIELDS = [
  "readingGuide",
  "statement",
  "organisation",
  "boundary",
  "planning",
  "legalRisk",
  "projects",
  "footprintText",
  "nonCo2",
  "energyReview",
  "fuelText",
  "truckText",
  "fleetText",
  "conclusions",
  "flexibility",
  "strategy",
  "co2TargetText",
  "energyTargetText",
  "shortTermStrategy",
  "planText",
  "justification",
  "progressText",
  "energyProgressText",
  "peersIntro",
  "peers",
  "peersText",
  "keyPersonsIntro",
  "keyPersons",
  "support",
  "communication",
  "channels",
  "audienceExternal",
  "audienceInternal",
  "commPlanning",
  "collaboration",
  "partnersText",
  "closing",
] as const satisfies readonly (keyof ReportTexts)[];
export type RichField = (typeof RICH_FIELDS)[number];
export const isRichField = (k: string): k is RichField => (RICH_FIELDS as readonly string[]).includes(k);

const REPORT_IMG = /^\/co2\/rapportage\/afbeelding\/[0-9a-f-]{36}$/;

/** HTML of eenvoudige opmaak? (HTML begint met een tag.) */
export const isHtml = (text: string) => /^\s*<[a-z]/i.test(text);

/** Alleen veilige opmaak (zoals de contextanalyse); afbeeldingen alleen van de eigen route van het jaarverslag. */
export const sanitizeReportHtml = (html: string) => sanitizeContextHtml(html, REPORT_IMG);

/** Lege opgemaakte tekst (alleen lege alinea's, <br> of spaties) telt als leeg. */
export function htmlIsEmpty(html: string): boolean {
  return !/<img\b/i.test(html) && !html.replace(/<[^>]*>/g, "").replace(/&nbsp;|\s/g, "");
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Eenvoudige opmaak → HTML voor de teksteditor (koppen, alinea's, opsommingen, tabellen met tussenkoppen, foto's). */
export function richToHtml(text: string, images: ReportImages = {}): string {
  if (!text.trim()) return "";
  if (isHtml(text)) return sanitizeReportHtml(text);
  return richBlocks(text)
    .map((b) => {
      if (b.kind === "h") return b.level === 2 ? `<h3>${esc(b.text)}</h3>` : `<h4>${esc(b.text)}</h4>`;
      if (b.kind === "ul") return `<ul>${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
      if (b.kind === "img") {
        const id = images[b.slot as keyof ReportImages];
        return id ? `<p><img src="${reportImageUrl(id)}" alt="" /></p>` : "";
      }
      if (b.kind === "table") {
        const head = b.head.some(Boolean) ? `<thead><tr>${b.head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>` : "";
        const rows = b.rows
          .map((r) =>
            r.group
              ? `<tr><td colspan="${b.head.length}"><strong>${esc(r.cells[0])}</strong></td></tr>`
              : `<tr>${r.cells.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`,
          )
          .join("");
        return `<table>${head}<tbody>${rows}</tbody></table>`;
      }
      return `<p>${b.text.split("\n").map(esc).join("<br />")}</p>`;
    })
    .join("");
}

/** Opgemaakte tekst uit de editor opslaan: opschonen, en leeg als er niets in staat. */
export function cleanEditorHtml(html: string): string {
  const clean = sanitizeReportHtml(html).trim();
  return htmlIsEmpty(clean) ? "" : clean;
}
