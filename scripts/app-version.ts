/**
 * Versienummer bepalen tijdens de build (Vercel, zie scripts/vercel-build.sh): elke productie-update krijgt het volgende
 * volgnummer (1.1, 1.2, …), opgeslagen in AppSetting `app.version`. Schrijft `.app-version.json`, dat next.config.ts leest.
 * Faalt nooit de build: bij een fout valt de app terug op het nummer uit package.json.
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync, writeFileSync } from "node:fs";
import {
  APP_VERSION_FILE,
  APP_VERSION_KEY,
  formatVersion,
  majorOf,
  nextVersionState,
  parseVersionState,
  versionMessage,
  type VersionFile,
} from "../src/lib/app-version";

const prisma = new PrismaClient();

async function main() {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  const production = process.env.VERCEL_ENV === "production";
  const commit = (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7);
  const params = {
    major: majorOf(pkg.version),
    commit,
    date: new Date().toISOString(),
    message: versionMessage(process.env.VERCEL_GIT_COMMIT_MESSAGE),
    production,
  };

  // Twee builds tegelijk mogen niet hetzelfde nummer krijgen: alleen opslaan als de stand niet intussen is gewijzigd.
  for (let attempt = 0; attempt < 3; attempt++) {
    const row = await prisma.appSetting.findUnique({ where: { key: APP_VERSION_KEY } });
    const { state, changed } = nextVersionState(parseVersionState(row?.value), params);
    if (changed) {
      const value = JSON.stringify(state);
      if (row) {
        const res = await prisma.appSetting.updateMany({ where: { key: APP_VERSION_KEY, value: row.value }, data: { value } });
        if (res.count === 0) continue;
      } else {
        try {
          await prisma.appSetting.create({ data: { key: APP_VERSION_KEY, value } });
        } catch {
          continue;
        }
      }
    }
    const version = formatVersion(state.major, state.minor);
    const file: VersionFile = production ? { version } : { version, preview: true };
    writeFileSync(APP_VERSION_FILE, JSON.stringify(file));
    console.log(`IMS: versie ${version}${changed ? " (nieuw)" : ""}${production ? "" : " (voorbeeld-build, nummer niet verhoogd)"}.`);
    return;
  }
  throw new Error("de versie werd tegelijk door een andere build bijgewerkt");
}

main()
  .catch((e) => console.log(`IMS: versienummer niet bepaald (${e instanceof Error ? e.message : e}); de app toont het nummer uit package.json.`))
  .finally(() => prisma.$disconnect());
