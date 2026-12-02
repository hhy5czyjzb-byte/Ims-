import { cache } from "react";
import { prisma } from "@/lib/db";
import { PAGE_TEXTS_KEY, parsePageTexts } from "@/lib/page-texts";

/** Eigen paginateksten, één keer per verzoek gelezen. */
export const getPageTexts = cache(async () => {
  const row = await prisma.appSetting.findUnique({ where: { key: PAGE_TEXTS_KEY } });
  return parsePageTexts(row?.value);
});
