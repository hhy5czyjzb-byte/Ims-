import { z } from "zod";
import { prisma } from "@/lib/db";

/** Onderbouwing van de frequenties en het auditteam (wie mag wat auditen), in AppSetting `auditprogram.settings`. */
export const PROGRAM_SETTINGS_KEY = "auditprogram.settings";

const settingsSchema = z.object({
  rationale: z.string().max(50_000).nullable().default(null),
  team: z
    .object({
      columns: z.array(z.string().max(200)).max(50),
      rows: z.array(z.object({ name: z.string().max(200), skills: z.array(z.string().max(200)).max(50) })).max(200),
    })
    .default({ columns: [], rows: [] }),
});
export type ProgramSettings = z.infer<typeof settingsSchema>;

export function parseProgramSettings(raw: string | null | undefined): ProgramSettings {
  try {
    return settingsSchema.parse(raw ? JSON.parse(raw) : {});
  } catch {
    return settingsSchema.parse({});
  }
}

export async function getProgramSettings(): Promise<ProgramSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: PROGRAM_SETTINGS_KEY } });
  return parseProgramSettings(row?.value);
}

export async function saveProgramSettings(settings: ProgramSettings, userId: string) {
  const value = JSON.stringify(settings);
  await prisma.appSetting.upsert({
    where: { key: PROGRAM_SETTINGS_KEY },
    create: { key: PROGRAM_SETTINGS_KEY, value, updatedById: userId },
    update: { value, updatedById: userId },
  });
}
