"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importAuditProgram, importAuditProgramV2 } from "@/app/(app)/audits/cyclus/actions";
import { isPlaceholder, parseAuditProgramWorkbook, type ParsedProgram } from "@/lib/audit-program";
import { isProgramV2, parseProgramV2, type ParsedProgramV2 } from "@/lib/audit-program-v2";
import { readXlsxWithFills } from "@/lib/xlsx-read";

/** Het eigen auditprogramma (Excel) in de browser lezen, voorbeeld tonen en inlezen. */
export function AuditProgramImport() {
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedProgram | null>(null);
  const [v2, setV2] = useState<ParsedProgramV2 | null>(null);
  const [replace, setReplace] = useState(true);
  const [fromYear, setFromYear] = useState<number>(new Date().getFullYear() - 3);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  async function onFile(f: File | undefined) {
    setError(null);
    setParsed(null);
    setV2(null);
    setDone(null);
    if (!f) return;
    setBusy(true);
    try {
      const sheets = await readXlsxWithFills(await f.arrayBuffer());
      if (isProgramV2(sheets)) {
        setV2(parseProgramV2(sheets));
        return;
      }
      const p = parseAuditProgramWorkbook(sheets);
      setParsed(p);
      if (p.years.length && !p.years.includes(fromYear))
        setFromYear(p.years.includes(new Date().getFullYear() - 3) ? new Date().getFullYear() - 3 : p.years[0]);
    } catch (e) {
      setError(e instanceof Error && /tabblad/.test(e.message) ? e.message : "Dit bestand kon niet worden gelezen. Is het een .xlsx-bestand?");
    } finally {
      setBusy(false);
    }
  }

  async function runV2() {
    if (!v2) return;
    setBusy(true);
    setError(null);
    const r = await importAuditProgramV2({
      replace,
      rationale: v2.rationale,
      items: v2.items,
      units: v2.units,
      executed: v2.executed.map((e) => ({ code: e.code, month: e.month, subject: e.subject })),
      coverage: v2.coverage,
    });
    setBusy(false);
    if (r.error) return setError(r.error);
    setDone(r.summary ?? "Ingelezen.");
    router.refresh();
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
          Het bestand wordt in je browser gelezen. Het nieuwe programma (kolommen Code, Audit, Soort, Onderdelen, per kwartaal P of U) wordt herkend met de
          tabbladen Onderdelen, Normdekking, Uitgevoerde audits en Toelichting. Bij het oude programma worden herkend: per onderdeel de minimale frequentie en
          de auditor, per kwartaal de auditnummers (groene cel = afgerond, anders gepland; &quot;x&quot; = projectie), de onderbouwing van de frequentie, het
          auditteam (groen = competent) en de auditmatrix (aandachtspunten per onderdeel).
        </p>
        {busy && <p className="text-sm text-neutral-600">Bezig…</p>}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-brand-red-dark">
            {error}
          </p>
        )}
      </section>

      {v2 && !done && (
        <section className="card space-y-3 text-sm">
          <h2>Wat er wordt ingelezen</h2>
          {v2.title && <p className="text-neutral-600">{v2.title}</p>}
          <dl className="grid grid-cols-[12rem_1fr] gap-y-1">
            <dt className="text-neutral-500">Audits in het programma</dt>
            <dd>
              {v2.items.length} ({v2.items.map((i) => i.code).join(", ")})
            </dd>
            <dt className="text-neutral-500">Jaren</dt>
            <dd>{v2.years.join(", ")}</dd>
            <dt className="text-neutral-500">Gepland (P) / uitgevoerd (U)</dt>
            <dd>
              {v2.items.reduce((n, i) => n + i.cells.filter((c) => c.mark === "P").length, 0)} /{" "}
              {v2.items.reduce((n, i) => n + i.cells.filter((c) => c.mark === "U").length, 0)} kwartalen
            </dd>
            <dt className="text-neutral-500">Onderdelen en locaties</dt>
            <dd>{v2.units.length || "—"}</dd>
            <dt className="text-neutral-500">Uitgevoerde audits</dt>
            <dd>{v2.executed.length || "—"}</dd>
            <dt className="text-neutral-500">Normdekking</dt>
            <dd>{v2.coverage.length ? `${v2.coverage.length} paragrafen (${[...new Set(v2.coverage.map((r) => r.norm))].join(", ")})` : "—"}</dd>
            <dt className="text-neutral-500">Toelichting</dt>
            <dd>{v2.rationale ? "ja" : "—"}</dd>
          </dl>
          {v2.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-amber-800">
              {v2.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="mt-1" />
            <span>
              <b>Dit wordt het nieuwe auditprogramma</b>: de huidige onderdelen die niet in dit bestand staan uit het programma halen. De audits zelf blijven
              altijd bestaan.
            </span>
          </label>
          <p className="text-xs text-neutral-500">
            Audits met een auditnummer dat al in de app staat worden gekoppeld, niet dubbel aangemaakt. Opnieuw inlezen werkt het programma bij. Daarna pas je
            alles verder aan in de app.
          </p>
          <button type="button" className="btn" disabled={busy} onClick={runV2}>
            Auditprogramma inlezen
          </button>
        </section>
      )}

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
