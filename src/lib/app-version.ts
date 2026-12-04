import { z } from "zod";

/**
 * Versienummer van de app (puur deel). Elke update die online komt (productie-deployment op Vercel) krijgt het volgende
 * volgnummer: 1.1, 1.2, … Het hoofdnummer staat in `package.json` (`version`, bijv. "1.0.0"); wordt dat "2.0.0", dan
 * begint de telling opnieuw bij 2.0. De stand staat in AppSetting `app.version` en wordt bijgewerkt door
 * `scripts/app-version.ts` tijdens de build (`scripts/vercel-build.sh`).
 */

export const APP_VERSION_KEY = "app.version";
/** Bestand dat het buildscript schrijft en `next.config.ts` leest (niet in git). */
export const APP_VERSION_FILE = ".app-version.json";
const MAX_HISTORY = 200;

const entrySchema = z.object({ version: z.string(), commit: z.string(), date: z.string(), message: z.string().optional() });
export type VersionEntry = z.infer<typeof entrySchema>;

const stateSchema = z.object({
  major: z.number().int().min(0),
  minor: z.number().int().min(0),
  commit: z.string(),
  history: z.array(entrySchema).default([]),
});
export type VersionState = z.infer<typeof stateSchema>;

export function parseVersionState(raw: string | null | undefined): VersionState | null {
  try {
    return raw ? stateSchema.parse(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export const formatVersion = (major: number, minor: number) => `${major}.${minor}`;

/** Hoofdnummer uit `package.json` ("1.0.0" → 1). */
export function majorOf(packageVersion: string): number {
  const n = parseInt(packageVersion, 10);
  return Number.isFinite(n) && n >= 0 ? n : 1;
}

/** Eerste regel van het commitbericht; samenvoegcommits ("Merge branch …") krijgen geen tekst. */
export function versionMessage(message: string | null | undefined): string | undefined {
  const first = (message ?? "").split("\n")[0].trim();
  if (!first || /^Merge (branch|pull request|remote-tracking)/i.test(first)) return undefined;
  return first.slice(0, 200);
}

/**
 * De volgende stand na een build.
 * - Alleen een productie-build met een (nieuwe) commit telt; een voorbeeld-build of dezelfde commit opnieuw bouwen niet.
 * - Zonder eerdere stand gold "x.0", dus de eerste update wordt x.1.
 * - Hoger hoofdnummer in package.json → x.0. Een lager hoofdnummer wordt genegeerd (nummers gaan nooit terug).
 */
export function nextVersionState(
  prev: VersionState | null,
  p: { major: number; commit: string; date: string; message?: string; production: boolean },
): { state: VersionState; changed: boolean } {
  const current: VersionState = prev ?? { major: p.major, minor: 0, commit: "", history: [] };
  if (!p.production || !p.commit || current.commit === p.commit) return { state: current, changed: false };
  const [major, minor] = p.major > current.major ? [p.major, 0] : [current.major, current.minor + 1];
  const entry: VersionEntry = { version: formatVersion(major, minor), commit: p.commit, date: p.date, ...(p.message ? { message: p.message } : {}) };
  return { state: { major, minor, commit: p.commit, history: [entry, ...current.history].slice(0, MAX_HISTORY) }, changed: true };
}

/** Wat het buildscript naar `.app-version.json` schrijft. */
export type VersionFile = { version: string; preview?: boolean };

/** Versie voor de weergave: uit het bestand van de build, anders "x.0" uit package.json (lokaal). */
export function displayVersion(file: Partial<VersionFile> | null, packageVersion: string): string {
  if (file?.version && /^\d+\.\d+$/.test(file.version)) return file.preview ? `${file.version} (voorbeeld)` : file.version;
  return formatVersion(majorOf(packageVersion), 0);
}
