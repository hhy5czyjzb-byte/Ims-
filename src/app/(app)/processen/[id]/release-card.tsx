import Link from "next/link";
import type { ProcessStatus } from "@prisma/client";
import { formatDate } from "@/lib/format";
import { nextProcessVersion } from "@/lib/process-version";
import { Field } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { releaseProcess } from "../actions";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";

/**
 * Versie en vrijgave van een proces: status, vrijgeven (alleen QHSE; eerste keer 1.0, daarna kleine of grote wijziging met
 * omschrijving) en de versiegeschiedenis (iedereen; elke versie is als momentopname in te zien).
 */
export function ReleaseCard({
  processId,
  canRelease,
  status,
  version,
  problems,
  hasSteps,
  versions,
  shownId,
}: {
  processId: string;
  canRelease: boolean;
  status: ProcessStatus;
  version: string | null;
  problems: string[];
  hasSteps: boolean;
  versions: { id: string; version: string; note: string; releasedAt: Date; releasedByName: string }[];
  shownId?: string;
}) {
  const minor = nextProcessVersion(version, "minor");
  const major = nextProcessVersion(version, "major");
  return (
    <section id="vrijgave" className="card mb-6 scroll-mt-4">
      <h3 className="mb-2 font-semibold">Versie en vrijgave</h3>

      {canRelease && (
        <div className="mb-4 print:hidden">
          {status === "RELEASED" && version ? (
            <p className="text-sm text-green-800">
              ✓ Versie {version} is vrijgegeven. Wijzig je iets, dan wordt het proces weer een concept tot je het opnieuw vrijgeeft.
            </p>
          ) : !hasSteps ? (
            <p className="text-sm text-neutral-600">Voeg eerst stappen toe; daarna kun je het proces vrijgeven.</p>
          ) : problems.length > 0 ? (
            <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <b>Vrijgeven kan nog niet</b>; vul eerst aan:
              <ul className="mt-1 list-disc pl-5">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <Link href={`/processen/${processId}?bewerken=1`}>Naar bewerken →</Link>
            </div>
          ) : (
            <Form action={releaseProcess.bind(null, processId)} className="space-y-3 rounded-md border border-neutral-200 bg-neutral-50 p-3">
              {version ? (
                <fieldset>
                  <legend className="label">Wat voor wijziging is het?</legend>
                  <div className="flex flex-wrap gap-2">
                    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm has-[:checked]:border-brand-red has-[:checked]:bg-red-50">
                      <input type="radio" name="kind" value="minor" defaultChecked className="accent-brand-red" />
                      <span>
                        <b>Kleine wijziging</b> → versie {minor}
                      </span>
                    </label>
                    <label className="flex cursor-pointer items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm has-[:checked]:border-brand-red has-[:checked]:bg-red-50">
                      <input type="radio" name="kind" value="major" className="accent-brand-red" />
                      <span>
                        <b>Grote wijziging</b> → versie {major}
                      </span>
                    </label>
                  </div>
                </fieldset>
              ) : (
                <input type="hidden" name="kind" value="minor" />
              )}
              <Field label={version ? "Wat is er gewijzigd? (verplicht)" : "Toelichting (optioneel)"}>
                <RichTextarea
                  name="note"
                  rows={2}
                  required={!!version}
                  maxLength={1000}

                  placeholder={version ? "Bijv. stap 'Externe melding' toegevoegd, termijnen aangepast" : "Eerste vrijgave"}
                />
              </Field>
              <SubmitButton confirm={version ? "Proces vrijgeven als nieuwe versie?" : "Proces vrijgeven als versie 1.0?"}>
                {version ? "Vrijgeven" : "Vrijgeven als versie 1.0"}
              </SubmitButton>
              <p className="text-xs text-neutral-500">
                Na vrijgave zien alle gebruikers deze versie. De vorige versie blijft bewaard in de geschiedenis hieronder.
              </p>
            </Form>
          )}
        </div>
      )}

      {versions.length === 0 ? (
        <p className="text-sm text-neutral-500">Nog geen vrijgegeven versies.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="table text-sm" data-export-name="Versies">
            <thead>
              <tr>
                <th>Versie</th>
                <th>Vrijgegeven op</th>
                <th>Door</th>
                <th>Wat is er gewijzigd</th>
                <th className="print:hidden" />
              </tr>
            </thead>
            <tbody>
              {versions.map((v, i) => (
                <tr key={v.id} className={v.id === shownId ? "bg-sky-50" : undefined}>
                  <td className="font-semibold whitespace-nowrap">
                    {v.version}
                    {i === 0 && <span className="ml-1 text-xs font-normal text-green-700">(geldend)</span>}
                  </td>
                  <td className="whitespace-nowrap">{formatDate(v.releasedAt)}</td>
                  <td>{v.releasedByName}</td>
                  <RichText as="td" text={v.note} />
                  <td className="text-right print:hidden">
                    {v.id === shownId ? (
                      <span className="text-xs text-neutral-500">getoond</span>
                    ) : (
                      <Link href={`/processen/${processId}?versie=${v.id}`}>Bekijken</Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
