import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { EMISSION_TYPE_LABEL } from "@/lib/co2";
import { latestDataYear } from "@/lib/co2-data";
import { loadCalculation } from "@/lib/co2-calculation";
import { calculationWorkbook } from "@/lib/co2-calculation-xlsx";
import { buildXlsx } from "@/lib/xlsx-writer";
import { serverLogo, subtitleFor } from "@/lib/register-export";

/**
 * Rekenbestand voor de auditor (Excel, met logo en in de huisstijl): samenvatting met controle, rekenmethode,
 * per emissiestroom, elke verbruiksregel met alle rekenstappen als formules, emissiefactoren, organisatiegrens en herkomst.
 */
export async function GET(request: Request) {
  const user = await requireUser();
  const sp = new URL(request.url).searchParams;
  const y = Number(sp.get("jaar"));
  const year = y >= 2000 && y <= 2100 ? y : await latestDataYear();
  const [calc, logo] = await Promise.all([loadCalculation(year), serverLogo(request)]);
  const sheets = calculationWorkbook(calc, {
    typeLabel: EMISSION_TYPE_LABEL[calc.inv.type],
    subtitle: subtitleFor(user.name),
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
