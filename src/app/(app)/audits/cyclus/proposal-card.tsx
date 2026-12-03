import Link from "next/link";
import { loadPlanProposal } from "@/lib/plan-proposal-data";
import { qIndex, type Quarter } from "@/lib/audit-program";
import { CYCLE_QUARTERS } from "@/lib/plan-proposal";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { acceptPlanProposal } from "./actions";

/** Voorstel voor de planning van een cyclus (alleen QHSE), te accepteren met één knop. */
export async function ProposalCard({ startYear, thisYear }: { startYear: number; thisYear: number }) {
  const { proposal } = await loadPlanProposal(startYear);
  const quarters = Array.from({ length: CYCLE_QUARTERS }, (_, i) => ({ year: startYear + Math.floor(i / 4), quarter: (i % 4) + 1 }));
  const has = (list: Quarter[], q: Quarter) => list.some((x) => qIndex(x) === qIndex(q));
  const newCount = proposal.rows.reduce((n, r) => n + r.quarters.length, 0);
  const firstYear = proposal.rows.reduce((n, r) => n + r.quarters.filter((q) => q.year === startYear).length, 0);
  const maxLoad = Math.max(1, ...proposal.load);
  const perYear = [0, 1, 2].map((y) => proposal.load.slice(y * 4, y * 4 + 4).reduce((a, b) => a + b, 0));

  return (
    <section id="voorstel" className="card mb-6 scroll-mt-4 border-2 border-sky-300">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2>
          Voorstel planning {startYear}–{startYear + 2}
        </h2>
        <form className="flex items-center gap-2 print:hidden">
          <label className="text-sm text-neutral-600" htmlFor="voorstel-jaar">
            Cyclus vanaf
          </label>
          <select id="voorstel-jaar" name="voorstel" defaultValue={String(startYear)} className="input w-28">
            {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => (
              <option key={y}>{y}</option>
            ))}
          </select>
          <button className="btn-secondary">Opnieuw berekenen</button>
        </form>
      </div>
      <p className="mb-3 text-sm text-neutral-600">
        Het IMS stelt per audit de kwartalen voor: uiterlijk de laatste audit (of het onderdeel dat het langst geleden is geaudit) plus de frequentie.
        Jaarlijkse en externe audits houden hun vaste kwartaal; audits die eens per cyclus nodig zijn, worden over de rustigste kwartalen en jaren verdeeld (de
        oudste eerst). Al geplande of uitgevoerde audits tellen mee. Er is nog niets opgeslagen: pas na <strong>Voorstel accepteren</strong> staat de planning
        in het systeem.
      </p>

      <div className="overflow-x-auto">
        <table className="table text-xs" data-export-name="Voorstel planning">
          <thead>
            <tr>
              <th>Audit</th>
              {quarters.map((q) => (
                <th key={qIndex(q)} className={`text-center ${q.quarter === 1 ? "border-l border-neutral-300" : ""}`}>
                  Q{q.quarter}
                  <div className="font-normal text-neutral-500">{q.year}</div>
                </th>
              ))}
              <th>Waarom</th>
            </tr>
          </thead>
          <tbody>
            {proposal.rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap font-medium">{r.label}</td>
                {quarters.map((q) => (
                  <td key={qIndex(q)} className={`text-center ${q.quarter === 1 ? "border-l border-neutral-300" : ""}`}>
                    {has(r.quarters, q) ? (
                      <span className="inline-block rounded border-2 border-dashed border-sky-500 bg-sky-50 px-1.5 font-semibold text-sky-900" title="Voorstel">
                        P
                      </span>
                    ) : has(r.kept, q) ? (
                      <span className="inline-block rounded border border-green-400 bg-green-100 px-1.5 text-green-900" title="Al gepland of uitgevoerd">
                        ✓
                      </span>
                    ) : null}
                  </td>
                ))}
                <td className="min-w-[18rem] text-neutral-600">{r.reasons.join(" ")}</td>
              </tr>
            ))}
            <tr className="font-semibold">
              <td>Interne audits per kwartaal</td>
              {proposal.load.map((n, i) => (
                <td key={i} className={`text-center ${i % 4 === 0 ? "border-l border-neutral-300" : ""}`}>
                  <span
                    className="inline-block min-w-6 rounded px-1"
                    style={{ background: n ? `rgba(14, 116, 144, ${0.12 + (0.5 * n) / maxLoad})` : undefined }}
                    title={`${n} interne audits in Q${(i % 4) + 1} ${startYear + Math.floor(i / 4)}`}
                  >
                    {n}
                  </span>
                </td>
              ))}
              <td className="font-normal text-neutral-600">
                Per jaar: {perYear.map((n, i) => `${startYear + i}: ${n}`).join(" · ")} (externe audits niet meegeteld)
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <Form action={acceptPlanProposal.bind(null, startYear)} className="mt-4 flex flex-wrap items-center gap-4 print:hidden">
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="audits" />
          Ook de {firstYear} audits van {startYear} direct aanmaken (met nummer AUD-{String(startYear % 100).padStart(2, "0")}-.. en checklist uit de
          normdekking)
        </label>
        {newCount > 0 ? (
          <SubmitButton confirm={`De planning (P's) van ${startYear}–${startYear + 2} wordt vervangen door dit voorstel. Doorgaan?`}>
            Voorstel accepteren ({newCount} kwartalen)
          </SubmitButton>
        ) : (
          <span className="text-sm text-neutral-600">Er hoeft niets extra ingepland te worden.</span>
        )}
        <Link href={`/audits/cyclus?van=${startYear}`} className="text-sm">
          Annuleren
        </Link>
        <p className="basis-full text-xs text-neutral-500">
          Accepteren vervangt de P&apos;s van {startYear}–{startYear + 2} van alle audits met een frequentie. Bestaande audits blijven staan; periodieke audits
          worden niet gewijzigd. Achteraf schuiven kan gewoon door op een vakje te klikken.
        </p>
      </Form>
    </section>
  );
}
