import { cache } from "react";
import { prisma } from "@/lib/db";
import { DEVIATION_PROCESS_KEY } from "@/lib/deviation-process";

/** Adres van het proces "Afwijkingen en corrigerende maatregelen" (werkwijze en termijnen), of null als het er niet (meer) is. */
export const deviationProcessHref = cache(async (): Promise<string | null> => {
  const row = await prisma.appSetting.findUnique({ where: { key: DEVIATION_PROCESS_KEY } });
  if (!row) return null;
  const p = await prisma.process.findUnique({ where: { id: row.value }, select: { id: true, active: true } });
  return p?.active ? `/processen/${p.id}` : null;
});
