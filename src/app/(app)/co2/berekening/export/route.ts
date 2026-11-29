import { readFile } from "node:fs/promises";
import path from "node:path";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { EMISSION_TYPE_LABEL } from "@/lib/co2";
import { latestDataYear } from "@/lib/co2-data";
import { loadCalculation } from "@/lib/co2-calculation";
import { calculationWorkbook } from "@/lib/co2-calculation-xlsx";
import { buildXlsx } from "@/lib/xlsx-writer";

/** Logo voor in het Excel-bestand: uit de map public, anders via de eigen site (online staat public niet altijd bij de functie). */
async function loadLogo(request: Request) {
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

/**
 * Rekenbestand voor de auditor (Excel, met logo en in de huisstijl): samenvatting met controle, rekenmethode,
 * per emissiestroom, elke verbruiksregel met alle rekenstappen als formules, emissiefactoren, organisatiegrens en herkomst.
 */
export async function GET(request: Request) {
  const user = await requireUser();
  const sp = new URL(request.url).searchParams;
  const y = Number(sp.get("jaar"));
  const year = y >= 2000 && y <= 2100 ? y : await latestDataYear();
  const [calc, logo] = await Promise.all([loadCalculation(year), loadLogo(request)]);
  const when = new Date().toLocaleString("nl-NL", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Amsterdam" });
  const sheets = calculationWorkbook(calc, {
    typeLabel: EMISSION_TYPE_LABEL[calc.inv.type],
    subtitle: `Rouwmaat Groep · Integraal managementsysteem · uitgedraaid op ${when} door ${user.name}`,
  });
  const bytes = await buildXlsx(sheets, logo);
  await logAudit({
    user,
    action: "VIEW",
    entityType: "Co2Calculation",
    entityId: String(year),
    summary: `Rekenbestand CO2-footprint ${year} gedownload (Excel)`,
  });
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="berekening-co2-footprint-${year}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
