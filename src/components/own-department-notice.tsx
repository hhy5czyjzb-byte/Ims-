import Link from "next/link";
import { ALL_DISCIPLINES } from "@/lib/own-department";
import type { OwnDepartmentState } from "@/lib/own-department-data";

function hrefWith(path: string, raw: Record<string, string | undefined>, discipline: string | null) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(raw)) if (v && k !== "discipline" && k !== "pagina") q.set(k, v);
  if (discipline !== null) q.set("discipline", discipline);
  const s = q.toString();
  return s ? `${path}?${s}` : path;
}

/** Melding boven een lijst die standaard op de eigen afdeling filtert, met "Alles tonen" (en terug). */
export function OwnDepartmentNotice({ own, path }: { own: OwnDepartmentState; path: string }) {
  if (!own.ids.length) return null;
  if (own.applied) {
    return (
      <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 print:hidden">
        <span>
          Je ziet standaard je eigen afdeling: <strong>{own.names.join(", ")}</strong> (en wat bedrijfsbreed is).
        </span>
        <Link href={hrefWith(path, own.raw, ALL_DISCIPLINES)} className="font-medium">
          Alles tonen
        </Link>
      </p>
    );
  }
  if (own.raw.discipline === ALL_DISCIPLINES) {
    return (
      <p className="mb-3 text-sm text-neutral-600 print:hidden">
        Je ziet alle bedrijfsonderdelen. <Link href={hrefWith(path, own.raw, null)}>Alleen mijn afdeling ({own.names.join(", ")})</Link>
      </p>
    );
  }
  return null;
}
