import { readFile } from "node:fs/promises";
import path from "node:path";
import { csvResponse, toCsv } from "@/lib/csv";
import { buildXlsx, registerSheet, type SheetInput } from "@/lib/xlsx-writer";
import { richToPlain } from "@/lib/rich-text";

/** Logo voor Excel op de server: uit de map public, anders via de eigen site (online staat public niet altijd bij de functie). */
export async function serverLogo(request: Request) {
  let png: Uint8Array | null = null;
  try {
    png = new Uint8Array(await readFile(path.join(process.cwd(), "public/brand/logo-kleur.png")));
  } catch {
    try {
      const res = await fetch(new URL("/brand/logo-kleur.png", request.url));
      if (res.ok) png = new Uint8Array(await res.arrayBuffer());
    } catch {
      png = null;
    }
  }
  if (!png || png.length < 24) return null;
  const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return { png, width: dv.getUint32(16), height: dv.getUint32(20) };
}

export const subtitleFor = (userName: string) =>
  `Rouwmaat Groep · Integraal managementsysteem · uitgedraaid op ${new Date().toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" })} door ${userName}`;

export async function xlsxResponse(request: Request, sheets: SheetInput[], filename: string): Promise<Response> {
  const bytes = await buildXlsx(sheets, await serverLogo(request));
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}

/** Excel gevraagd? (`?formaat=xlsx`; zonder = CSV voor herimport) */
export const wantsXlsx = (request: Request) => new URL(request.url).searchParams.get("formaat") === "xlsx";

/**
 * Export van een register: Excel in de huisstijl (`?formaat=xlsx`) of CSV (voor herimport), uit dezelfde kolommen en regels.
 */
export async function registerResponse(
  request: Request,
  p: { userName: string; title: string; sheetName: string; fileBase: string; header: string[]; rows: unknown[][]; notes?: string[] },
): Promise<Response> {
  const date = new Date().toISOString().slice(0, 10);
  if (!wantsXlsx(request)) return csvResponse(toCsv([p.header, ...p.rows]), `${p.fileBase}-${date}.csv`);
  // CSV houdt de opmaaktekens (herimport behoudt de opmaak); Excel toont de tekst zonder **, * en ###.
  const rows = p.rows.map((r) => r.map((c) => (typeof c === "string" ? richToPlain(c) : c)));
  const sheet = registerSheet({ name: p.sheetName, title: p.title, subtitle: subtitleFor(p.userName), header: p.header, rows, notes: p.notes });
  return xlsxResponse(request, [sheet], `${p.fileBase}-${date}.xlsx`);
}
