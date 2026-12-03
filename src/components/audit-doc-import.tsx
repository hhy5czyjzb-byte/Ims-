"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importAuditDocument } from "@/app/(app)/audits/checklists/import-actions";
import { htmlToBlocks, parseAuditDocument, type ParsedAuditDoc } from "@/lib/checklist-doc-import";
import { questionStats } from "@/lib/checklists";
import { QUESTION_ANSWER_LABEL } from "@/lib/labels";

/** Auditverslag in Word in de browser lezen (mammoth), voorbeeld tonen en inlezen als checklist (en audit). */
export function AuditDocImport() {
  const router = useRouter();
  const [parsed, setParsed] = useState<ParsedAuditDoc | null>(null);
  const [name, setName] = useState("");
  const [withAudit, setWithAudit] = useState(true);
  const [saveChecklist, setSaveChecklist] = useState(true);
  const [attach, setAttach] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ auditId?: string; templateId?: string; summary: string } | null>(null);

  async function onFile(f: File | undefined) {
    setError(null);
    setParsed(null);
    setDone(null);
    if (!f) return;
    if (!/\.docx$/i.test(f.name)) return setError("Alleen Word-bestanden (.docx) kunnen worden ingelezen.");
    setBusy(true);
    try {
      const mammoth = (await import("mammoth")).default;
      const { value } = await mammoth.convertToHtml(
        { arrayBuffer: await f.arrayBuffer() },
        { convertImage: mammoth.images.imgElement(async () => ({ src: "" })) },
      );
      const doc = new DOMParser().parseFromString(`<div>${value}</div>`, "text/html");
      const p = parseAuditDocument(htmlToBlocks(doc.body), f.name);
      if (p.questions.length === 0) return setError(p.warnings[0] ?? "Geen auditvragen gevonden.");
      setParsed(p);
      setName(p.normHint ? `BRL ${p.normHint} interne audit` : p.title.replace(/\s*\(.*\)$/, ""));
      // Rapport met referentiekolommen (ISO/VCA): standaard geen eigen checklist, wel de getoetste paragrafen.
      setSaveChecklist(p.coverage.length === 0);
      setAttach(true);
    } catch {
      setError("Dit bestand kon niet worden gelezen. Is het een Word-bestand (.docx)?");
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!parsed) return;
    setBusy(true);
    setError(null);
    const r = await importAuditDocument({ ...parsed, checklistName: name.trim(), saveChecklist, createAudit: withAudit, attachToExisting: attach });
    setBusy(false);
    if (r.error) return setError(r.error);
    setDone({ auditId: r.auditId, templateId: r.templateId, summary: r.summary ?? "Ingelezen." });
    router.refresh();
  }

  const stats = parsed ? questionStats(parsed.questions.map((q) => q.answer)) : null;
  const sections = parsed ? [...new Set(parsed.questions.map((q) => q.section ?? "Zonder kopje"))] : [];
  const findings = parsed?.questions.filter((q) => q.answer === "PARTLY" || q.answer === "NO") ?? [];

  return (
    <div className="space-y-4">
      <section className="card space-y-3">
        <label className="block">
          <span className="label">Auditverslag (.docx)</span>
          <input type="file" accept=".docx" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} className="block text-sm" />
        </label>
        <p className="text-xs text-neutral-500">
          Het bestand wordt in je browser gelezen. Herkend worden tabellen met de kolommen Artikel, Auditvraag, Auditbewijs/Bevinding, Conclusie en
          Advies/Maatregel (de kop erboven wordt het kopje), het auditplan, de auditor, scope, doelstelling en conclusie. Bij de rapporten van de interne audits
          ISO 9001/14001/VCA (Onderwerp | Auditbewijs | Referentie 9 / 14 / VCA | Conclusie | Advies) worden de paragrafen uit de referentiekolommen de
          getoetste paragrafen van de audit.
        </p>
        {busy && <p className="text-sm text-neutral-600">Bezig…</p>}
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-brand-red-dark">
            {error}
          </p>
        )}
      </section>

      {parsed && stats && !done && (
        <section className="card space-y-3 text-sm">
          <h2>Wat er wordt ingelezen</h2>
          <dl className="grid grid-cols-[10rem_1fr] gap-y-1">
            <dt className="text-neutral-500">Vragen</dt>
            <dd>
              {stats.total} vragen in {sections.length} kopjes: {sections.join(" · ")}
            </dd>
            <dt className="text-neutral-500">Audit</dt>
            <dd className="font-medium">{parsed.title}</dd>
            <dt className="text-neutral-500">Datum</dt>
            <dd>{parsed.date ? parsed.date.split("-").reverse().join("-") : "—"}</dd>
            <dt className="text-neutral-500">Auditor(s)</dt>
            <dd>{parsed.auditor ?? "—"}</dd>
            <dt className="text-neutral-500">Auditee(s)</dt>
            <dd>{parsed.auditee ?? "—"}</dd>
            {parsed.coverage.length > 0 && (
              <>
                <dt className="text-neutral-500">Getoetste paragrafen</dt>
                <dd>
                  {(["ISO 9001", "ISO 14001", "VCA"] as const).map((n) => {
                    const list = parsed.coverage.filter((c) => c.norm === n).map((c) => (c.clause.includes(".") ? c.clause : `H${c.clause}`));
                    return list.length ? (
                      <div key={n}>
                        <span className="font-medium">{n}:</span> {list.join(", ")}
                      </div>
                    ) : null;
                  })}
                  <span className="block text-xs text-neutral-500">
                    Uit de referentiekolommen (9 / 14 / VCA). Een hoofdstuk (H10) of paragraaf met onderliggende eisen (7.1) telt voor alle onderliggende eisen.
                    Ze worden de getoetste paragrafen van de audit (Normdekking en Per normeis per jaar).
                  </span>
                </dd>
              </>
            )}
            <dt className="text-neutral-500">Conclusies</dt>
            <dd>
              {stats.yes} {QUESTION_ANSWER_LABEL.YES.toLowerCase()}, {stats.partly} deels, {stats.no} niet, {stats.na} n.v.t.
              {stats.total - stats.assessed > 0 && `, ${stats.total - stats.assessed} zonder conclusie`}
            </dd>
          </dl>

          {parsed.code && (
            <label className="flex items-start gap-2">
              <input type="checkbox" checked={attach} onChange={(e) => setAttach(e.target.checked)} className="mt-1" />
              <span>
                Bestaat audit {parsed.code} al (bijv. ingelezen uit het auditprogramma)? Dan die aanvullen
                <span className="block text-xs text-neutral-500">
                  De getoetste paragrafen en normen worden toegevoegd; vragen en bevindingen alleen als de audit die nog niet heeft. Zo ontstaat er geen dubbele
                  audit.
                </span>
              </span>
            </label>
          )}
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={saveChecklist} onChange={(e) => setSaveChecklist(e.target.checked)} className="mt-1" />
            <span>De vragen ook bewaren als eigen checklist (voor volgende audits)</span>
          </label>
          <label className={`block ${saveChecklist ? "" : "hidden"}`}>
            <span className="label">Naam van de checklist</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={200} className="input" />
            <span className="mt-1 block text-xs text-neutral-500">
              Alleen de vragen (zonder antwoorden) worden een checklist, om bij volgende audits te gebruiken. Bestaat er al een checklist met deze naam, dan
              blijft die ongewijzigd.
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={withAudit} onChange={(e) => setWithAudit(e.target.checked)} className="mt-1" />
            <span>
              Ook deze audit inlezen, met de conclusies en bevindingen
              <span className="block text-xs text-neutral-500">
                &quot;Voldoet deels&quot; wordt een observatie / verbeterpunt (&quot;Verbeterkans: …&quot;), &quot;voldoet niet&quot; een minor; een advies of
                maatregel wordt een open actie bij de bevinding. Dat zijn er hier {findings.length}.
              </span>
            </span>
          </label>

          {withAudit && findings.length > 0 && (
            <div className="overflow-x-auto">
              <table className="table text-xs">
                <thead>
                  <tr>
                    <th>Nr.</th>
                    <th>Conclusie</th>
                    <th>Bevinding</th>
                    <th>Advies / maatregel</th>
                  </tr>
                </thead>
                <tbody>
                  {findings.map((q, i) => (
                    <tr key={i}>
                      <td className="whitespace-nowrap">{q.clause}</td>
                      <td>{QUESTION_ANSWER_LABEL[q.answer]}</td>
                      <td>{(q.notes ?? q.question).slice(0, 160)}</td>
                      <td>{q.advice?.slice(0, 120) ?? "—"}</td>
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
          <button type="button" className="btn" disabled={busy || (saveChecklist && !name.trim()) || (!saveChecklist && !withAudit)} onClick={run}>
            {withAudit ? (saveChecklist ? "Checklist en audit inlezen" : "Audit inlezen") : "Checklist inlezen"}
          </button>
        </section>
      )}

      {done && (
        <section className="card space-y-2 text-sm">
          <p className="text-green-800">✓ {done.summary}</p>
          <div className="flex flex-wrap gap-2">
            {done.auditId && (
              <Link href={`/audits/${done.auditId}`} className="btn no-underline">
                Naar de audit
              </Link>
            )}
            {done.templateId && (
              <Link href={`/audits/checklists/${done.templateId}`} className="btn-secondary no-underline">
                Naar de checklist
              </Link>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
