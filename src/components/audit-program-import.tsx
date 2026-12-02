"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importAuditProgram } from "@/app/(app)/audits/cyclus/actions";
import { isPlaceholder, parseAuditProgramWorkbook, type ParsedProgram } from "@/lib/audit-program";
import { readXlsxWithFills } from "@/lib/xlsx-read";

/** Het eigen auditprogramma (Excel) in de browser lezen, voorbeeld tonen en inlezen. */
export function AuditProgramImport() {
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedProgram | null>(null);
  const [fromYear, setFromYear] = useState<number>(new Date().getFullYear() - 3);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function onFile(f: File | undefined) {
    setError(null);
    setParsed(null);
    setDone(null);
    if (!f) return;
    setBusy(true);
    try {
      const p = parseAuditProgramWorkbook(await readXlsxWithFills(await f.arrayBuffer()));
      setParsed(p);
      if (p.years.length && !p.years.includes(fromYear))
        setFromYear(p.years.includes(new Date().getFullYear() - 3) ? new Date().getFullYear() - 3 : p.years[0]);
    } catch (e) {
      setError(e instanceof Error && /tabblad/.test(e.message) ? e.message : "Dit bestand kon niet worden gelezen. Is het een .xlsx-bestand?");
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    const r = await importAuditProgram({ fromYear, rationale: parsed.rationale, team: parsed.team, items: parsed.items });
    setBusy(false);
    if (r.error) return setError(r.error);
    setDone(r.summary ?? "Ingelezen.");
    router.refresh();
  }

  const cells = parsed?.items.flatMap((i) => i.cells.filter((c) => c.year >= fromYear)) ?? [];
  const codes = new Set(cells.filter((c) => c.token !== "x" && !isPlaceholder(c.token)).map((c) => c.token));
  const doneCodes = new Set(cells.filter((c) => c.done && c.token !== "x" && !isPlaceholder(c.token)).map((c) => c.token));
  const marks = cells.filter((c) => c.token === "x" || isPlaceholder(c.token)).length;
  const groups = parsed ? [...new Set(parsed.items.map((i) => i.group ?? "Zonder kopje"))] : [];

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <label className="block">
          <span className="label">Auditprogramma (.xlsx)</span>
          <input type="file" accept=".xlsx" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} className="block text-sm" />
        </label>
        <p className="text-xs text-neutral-500">
          Het bestand wordt in je browser gelezen. Herkend worden: per onderdeel de minimale frequentie en de auditor, per kwartaal de auditnummers (groene cel
          = afgerond, anders gepland; &quot;x&quot; = projectie), de onderbouwing van de frequentie, het auditteam (groen = competent) en de auditmatrix
          (aandachtspunten per onderdeel).
        </p>
        {busy && <p className="text-sm text-neutral-600">Bezig…</p>}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-brand-red-dark">
            {error}
          </p>
        )}
      </section>

      {parsed && !done && (
        <section className="card space-y-3 text-sm">
          <h2>Wat er wordt ingelezen</h2>
          <dl className="grid grid-cols-[12rem_1fr] gap-y-1">
            <dt className="text-neutral-500">Onderdelen</dt>
            <dd>
              {parsed.items.length} in {groups.length} kopjes
            </dd>
            <dt className="text-neutral-500">Audits vanaf</dt>
            <dd>
              <select value={fromYear} onChange={(e) => setFromYear(Number(e.target.value))} className="input inline-block w-28 py-1">
                {parsed.years.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <span className="ml-2 text-xs text-neutral-500">oudere jaren worden niet overgenomen; neem minstens één volledige cyclus (3 jaar) mee</span>
            </dd>
            <dt className="text-neutral-500">Audits</dt>
            <dd>
              {codes.size} auditnummers ({doneCodes.size} afgerond, {codes.size - doneCodes.size} gepland); een audit met hetzelfde nummer in de titel wordt
              gekoppeld in plaats van opnieuw aangemaakt
            </dd>
            <dt className="text-neutral-500">Projecties</dt>
            <dd>{marks}</dd>
            <dt className="text-neutral-500">Onderbouwing</dt>
            <dd>{parsed.rationale ? "ja" : "—"}</dd>
            <dt className="text-neutral-500">Auditteam</dt>
            <dd>{parsed.team ? `${parsed.team.rows.length} personen, ${parsed.team.columns.length} competenties` : "—"}</dd>
          </dl>
          {parsed.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-amber-800">
              {parsed.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-neutral-500">
            Bestaande onderdelen met hetzelfde kopje, dezelfde naam en dezelfde uitvoerder worden bijgewerkt; audits met hetzelfde nummer worden niet dubbel
            aangemaakt; er wordt niets verwijderd. Daarna richt je alles verder in de app in.
          </p>
          <button type="button" className="btn" disabled={busy} onClick={run}>
            Auditprogramma inlezen
          </button>
        </section>
      )}

      {done && (
        <section className="card space-y-2 text-sm">
          <p className="text-green-800">✓ {done}</p>
          <Link href="/audits/cyclus" className="btn no-underline">
            Naar het auditprogramma
          </Link>
        </section>
      )}
    </div>
  );
}
