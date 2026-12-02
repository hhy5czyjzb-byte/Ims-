"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importAuditWorkbook } from "@/app/(app)/audits/import-actions";
import { parseAuditWorkbook, type ImportClass, type ParsedAuditWorkbook } from "@/lib/audit-import";
import type { Rows } from "@/lib/co2-workbook";

const CLASS_LABEL: Record<ImportClass, string> = { MAJOR: "Major", MINOR: "Minor", OBSERVATION: "Observatie / verbeterpunt" };

/** Interne audit CO2-prestatieladder (Excel) in de browser lezen, voorbeeld tonen en inlezen. */
export function AuditWorkbookImport() {
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedAuditWorkbook | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ auditId: string; summary: string } | null>(null);

  async function onFile(f: File | undefined) {
    setError(null);
    setParsed(null);
    setDone(null);
    if (!f) return;
    setBusy(true);
    try {
      const { default: readXlsxFile } = await import("read-excel-file/browser");
      const sheets = await readXlsxFile(f);
      const map: Record<string, Rows> = Object.fromEntries(sheets.map((s) => [s.sheet, s.data as unknown as Rows]));
      setParsed(parseAuditWorkbook(map, f.name));
    } catch (e) {
      setError(e instanceof Error && /Deel/.test(e.message) ? e.message : "Dit bestand kon niet worden gelezen. Is het een .xlsx-bestand?");
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    const r = await importAuditWorkbook(parsed);
    setBusy(false);
    if (r.error) return setError(r.error);
    if (r.auditId) {
      setDone({ auditId: r.auditId, summary: r.summary ?? "Ingelezen." });
      router.refresh();
    }
  }

  const findings = parsed?.items.filter((i) => i.finding) ?? [];
  const count = (c: ImportClass) => findings.filter((f) => f.finding!.classification === c).length;

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <label className="block">
          <span className="label">Auditbestand (.xlsx)</span>
          <input type="file" accept=".xlsx" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} className="block text-sm" />
        </label>
        <p className="text-xs text-neutral-500">
          Het bestand wordt in je browser gelezen; alleen de gegevens van de audit gaan naar het IMS. De eisen worden normeisen bij de norm CO2-prestatieladder
          (bestaande eisen blijven ongewijzigd).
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
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1">
            <dt className="text-neutral-500">Audit</dt>
            <dd className="font-medium">{parsed.title}</dd>
            <dt className="text-neutral-500">Datum</dt>
            <dd>{parsed.date ? parsed.date.split("-").reverse().join("-") : "—"}</dd>
            <dt className="text-neutral-500">Auditor(s)</dt>
            <dd>{parsed.auditor ?? "—"}</dd>
            <dt className="text-neutral-500">Auditee(s)</dt>
            <dd>{parsed.auditee ?? "—"}</dd>
            <dt className="text-neutral-500">Eisen</dt>
            <dd>
              {parsed.requirements.length} (normeisen CO2-prestatieladder), waarvan {parsed.items.length} beoordeeld
            </dd>
            <dt className="text-neutral-500">Bevindingen</dt>
            <dd>
              {findings.length}: {count("MAJOR")} major, {count("MINOR")} minor, {count("OBSERVATION")} observatie / verbeterpunt (waarvan{" "}
              {findings.filter((f) => f.finding!.description.startsWith("Verbetermogelijkheid:")).length} verbetermogelijkheid)
            </dd>
            <dt className="text-neutral-500">Acties</dt>
            <dd>
              {parsed.items.filter((i) => i.action).length} corrigerende maatregelen ({parsed.items.filter((i) => i.action?.done).length} afgerond)
            </dd>
          </dl>
          {findings.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table text-xs">
                <thead>
                  <tr>
                    <th>Eis</th>
                    <th>Classificatie</th>
                    <th>Bevinding</th>
                    <th>Maatregel</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map((f) => (
                    <tr key={f.clause}>
                      <td className="whitespace-nowrap">{f.clause}</td>
                      <td>{CLASS_LABEL[f.finding!.classification]}</td>
                      <td>{f.finding!.description.length > 160 ? `${f.finding!.description.slice(0, 160)}…` : f.finding!.description}</td>
                      <td>{f.action ? `${f.action.title.slice(0, 80)}${f.action.done ? " (afgerond)" : ""}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {parsed.warnings.length > 0 && (
            <ul className="list-disc pl-5 text-amber-800">
              {parsed.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          <p className="text-xs text-neutral-500">
            De audit wordt een gewone audit in de app. Major/minor-bevindingen blijven open tot de oorzaak is ingevuld bij de corrigerende maatregel (actie);
            observaties met een afgeronde maatregel worden afgehandeld. De scores uit Deel 2 worden niet overgenomen.
          </p>
          <button type="button" className="btn" disabled={busy} onClick={run}>
            Audit inlezen
          </button>
        </section>
      )}

      {done && (
        <section className="card text-sm">
          <p className="mb-2 text-green-800">✓ {done.summary}</p>
          <Link href={`/audits/${done.auditId}`} className="btn">
            Naar de audit
          </Link>
        </section>
      )}
    </div>
  );
}
