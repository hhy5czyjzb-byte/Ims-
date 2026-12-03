import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { EMISSION_TYPE_LABEL, SCOPE_NAME } from "@/lib/co2";
import { latestDataYear } from "@/lib/co2-data";
import { loadCalculation } from "@/lib/co2-calculation";
import { formatDate, formatDateTime } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { Co2Nav } from "@/components/co2-nav";
import { RichText } from "@/components/rich-text";

export const metadata = { title: "Berekening CO2-footprint" };

const nl = (v: number, d = 1) => v.toLocaleString("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d });
const qty = (v: number) => v.toLocaleString("nl-NL", { maximumFractionDigits: 2 });
const t = (kg: number) => nl(kg / 1000, 2);
const g = (kgPerUnit: number | null) => (kgPerUnit === null ? "—" : (Math.round(kgPerUnit * 1000 * 100) / 100).toLocaleString("nl-NL"));
const pct = (f: number) => `${(f * 100).toLocaleString("nl-NL", { maximumFractionDigits: 1 })}%`;

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand-red text-sm font-bold text-white" data-export="skip">
        {n}
      </span>
      <div className="min-w-0 text-sm leading-relaxed text-neutral-800">
        <h3 className="text-sm font-semibold text-neutral-900">
          <span className="hidden print:inline">{n}. </span>
          {title}
        </h3>
        <div>{children}</div>
      </div>
    </li>
  );
}

/**
 * Verantwoording van de CO2-berekening (audittrail): methode, gebruikte factoren met bron, per emissiestroom elke
 * verbruiksregel met alle rekenstappen en herkomst, en een controle dat alles optelt tot de emissie-inventaris.
 */
export default async function CalculationPage({ searchParams }: { searchParams: Promise<{ jaar?: string; regels?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const year = Number(sp.jaar) >= 2000 && Number(sp.jaar) <= 2100 ? Number(sp.jaar) : await latestDataYear();
  const showAll = sp.regels === "alle";
  const calc = await loadCalculation(year);
  const { inv } = calc;
  await logAudit({ user, action: "VIEW", entityType: "Co2Calculation", entityId: String(year), summary: `Berekening CO2-footprint ${year} bekeken` });
  const typeLabel = EMISSION_TYPE_LABEL[inv.type];
  const perFte = inv.fte ? inv.totalKg / 1000 / inv.fte : null;

  return (
    <>
      <span hidden data-export-title={`Berekening CO2-footprint ${year}`} />
      <PageHeader
        title="CO2-prestatieladder"
        excelHref={`/co2/berekening/export?jaar=${year}`}
        description={`Hoe de CO2-footprint ${year} is berekend: de methode, de gebruikte emissiefactoren met bron, en per emissiestroom elke verbruiksregel met alle rekenstappen en de herkomst. Bedoeld als verantwoording voor de (interne en externe) auditor.`}
      />
      <Co2Nav />

      <form className="mb-4 flex flex-wrap items-end gap-2 print:hidden">
        <label className="block">
          <span className="label">Jaar</span>
          <select name="jaar" defaultValue={year} className="input">
            {Array.from({ length: 8 }, (_, i) => new Date().getUTCFullYear() - i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        {showAll && <input type="hidden" name="regels" value="alle" />}
        <button className="btn-secondary">Tonen</button>
        <Link href={`/co2/berekening?jaar=${year}${showAll ? "" : "&regels=alle"}`} className="btn-secondary">
          {showAll ? "Regels inklappen" : "Alle verbruiksregels uitklappen"}
        </Link>
      </form>
      <p className="mb-4 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900 print:hidden">
        <strong>Uitdraai voor de auditor</strong> (knoppen bovenaan): <strong>Afdrukken / PDF</strong> en <strong>Word</strong> geven deze pagina met alle
        verbruiksregels, op A4 liggend. <strong>Excel</strong> is het volledige rekenbestand met logo: samenvatting met controle, rekenmethode, per
        emissiestroom, elke verbruiksregel met alle rekenstappen als formules (dus na te rekenen), herkomst per regel, emissiefactoren en organisatiegrens.
      </p>

      {/* 1. Uitkomst en controle */}
      <section className="card mb-4">
        <h2 className="mb-1">Uitkomst {year} en controle</h2>
        <p className="mb-3 text-sm text-neutral-600">
          {calc.recordCount} verbruiksregels, {typeLabel.toLowerCase()}-emissiefactoren. Totaal <strong>{t(inv.totalKg)} t CO2</strong>
          {perFte !== null && (
            <>
              {" "}
              · {nl(perFte, 2)} t CO2 per FTE ({nl(inv.fte!, 1)} FTE)
            </>
          )}
          .
        </p>
        <div className="overflow-x-auto">
          <table className="table max-w-3xl" data-export-name="Controle">
            <thead>
              <tr>
                <th>Scope</th>
                <th className="text-right">Som van de verbruiksregels (t)</th>
                <th className="text-right">Emissie-inventaris / jaarverslag (t)</th>
                <th>Controle</th>
              </tr>
            </thead>
            <tbody>
              {calc.reconciliation.map((r) => (
                <tr key={r.scope}>
                  <td>{SCOPE_NAME[r.scope]}</td>
                  <td className="text-right tabular-nums">{t(r.records)}</td>
                  <td className="text-right tabular-nums">{t(r.inventory)}</td>
                  <td className={r.ok ? "text-green-700" : "font-semibold text-red-700"}>{r.ok ? "✓ sluit" : "✗ verschil"}</td>
                </tr>
              ))}
              <tr className="bg-neutral-50 font-semibold">
                <td>Totaal</td>
                <td className="text-right tabular-nums">{t(calc.reconciliation.reduce((n, r) => n + r.records, 0))}</td>
                <td className="text-right tabular-nums">{t(inv.totalKg)}</td>
                <td className={calc.reconciled ? "text-green-700" : "text-red-700"}>{calc.reconciled ? "✓ sluit" : "✗ verschil"}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {calc.missingFactor > 0 && (
          <p className="mt-2 rounded bg-amber-50 px-3 py-2 text-sm text-amber-900">
            ⚠ {calc.missingFactor} verbruiksregel(s) zonder geldige emissiefactor: die tellen niet mee. Vul de factor aan bij{" "}
            <Link href="/co2/factoren">Emissiefactoren</Link>.
          </p>
        )}
        <p className="mt-2 text-xs text-neutral-500">
          De app rekent onafgerond en rondt alleen bij het tonen af. Elke uitkomst in de footprint, de emissie-inventaris, de voortgang en het jaarverslag komt
          uit deze zelfde berekening.
        </p>
      </section>

      {/* 2. Methode */}
      <section className="card mb-4">
        <h2 className="mb-3">Zo wordt gerekend</h2>
        <div className="mb-4 rounded-lg border-l-4 border-brand-red bg-neutral-50 px-4 py-3 text-sm">
          <div className="font-semibold">Per verbruiksregel</div>
          <div className="mt-1 font-mono text-[13px]">
            uitstoot (kg CO2) = hoeveelheid × (organisatiegrens % ÷ 100) × deel in {year} × emissiefactor (kg CO2 per eenheid)
          </div>
          <div className="mt-1 text-neutral-600">De uitstoot per emissiestroom en per scope is de som van de regels; tonnen = kg ÷ 1.000.</div>
        </div>
        <ol className="space-y-4">
          <Step n={1} title="Verbruik">
            Elke verbruiksregel komt uit het CO2-dashboard (Excel, tabblad &ldquo;Data scope 1&amp;2&rdquo;, met het regelnummer) of is handmatig ingevoerd. Per
            regel staat hieronder de herkomst, de bron (bijv. factuur of tankpasoverzicht) en wie hem heeft ingevoerd. Bij het inlezen telt per organisatie en
            jaar de footprint &ldquo;Heel jaar&rdquo;; &ldquo;Half jaar&rdquo; alleen als er nog geen heel jaar is.
          </Step>
          <Step n={2} title="Organisatiegrens">
            Elke regel telt mee voor het aandeel van de organisatie binnen de organisatiegrens:{" "}
            {calc.organisations.length
              ? calc.organisations.map((o, i) => (
                  <span key={o.name}>
                    {i > 0 && ", "}
                    {o.name} {nl(o.boundaryPct, 0)}%{!o.active && " (niet actief)"}
                  </span>
                ))
              : "geen organisaties vastgelegd (alle regels tellen voor 100%)"}
            . <Link href="/co2/instellingen">Instellingen</Link>
          </Step>
          <Step n={3} title="Periode">
            Alleen het deel van een verbruiksperiode dat binnen 1 januari t/m 31 december {year} valt telt mee, naar rato van het aantal dagen. Een jaaropgave
            telt dus volledig; een periode van december tot en met januari voor een deel in elk jaar.
          </Step>
          <Step n={4} title="Emissiefactor">
            Type uitstoot: <strong>{typeLabel}</strong> (instelling). Per energiedrager geldt de factor die gold op de begindatum van het verbruik (of op 1
            januari als het verbruik eerder begon); factoren uit het CO2-dashboard gelden vanaf 1 januari van hun jaar. De gebruikte factoren staan hieronder,
            met bron en laatste wijziging; controleer ze tegen{" "}
            <a href="https://www.co2emissiefactoren.nl" target="_blank" rel="noopener noreferrer">
              CO2emissiefactoren.nl
            </a>
            .
          </Step>
          <Step n={5} title="Scope">
            De scope volgt uit de energiedrager (scope 1 brandstof en gas, scope 2 elektriciteit, zakelijk reizen); een verbruiksregel kan een afwijkende scope
            hebben.
          </Step>
          {inv.locationBased && (
            <Step n={6} title="Location-based scope 2 (ter informatie)">
              Alle elektriciteit (ook groene stroom en teruglevering): {qty(inv.locationBased.kwh)} kWh × {g(inv.locationBased.factorKg)} g/kWh (
              {inv.locationBased.carrierName}) = {inv.locationBased.kg === null ? "—" : t(inv.locationBased.kg)} t CO2. Telt niet mee in het totaal.
            </Step>
          )}
          <Step n={inv.locationBased ? 7 : 6} title="Intensiteit">
            {perFte !== null ? (
              <>
                Totaal {t(inv.totalKg)} t ÷ {nl(inv.fte!, 1)} FTE = <strong>{nl(perFte, 2)} t CO2 per FTE</strong>.
              </>
            ) : (
              <>Nog geen aantal FTE voor {year} vastgelegd (Instellingen → kengetallen).</>
            )}
          </Step>
        </ol>
      </section>

      {/* 3. Emissiefactoren */}
      <section className="card mb-4">
        <h2 className="mb-1">Gebruikte emissiefactoren {year}</h2>
        <p className="mb-3 text-sm text-neutral-600">
          Factor in gram CO2 per eenheid (zoals in het CO2-dashboard); in de berekening in kg (÷ 1.000). Wijzigingen staan in het{" "}
          <Link href="/co2/logboek?onderdeel=EmissionFactor">logboek</Link>.
        </p>
        <div className="overflow-x-auto">
          <table className="table" data-export-name="Emissiefactoren">
            <thead>
              <tr>
                <th>Energiedrager</th>
                <th>Eenheid</th>
                <th className="text-right">WTW (g/eenheid)</th>
                <th className="text-right">TTW (g/eenheid)</th>
                <th>Geldig vanaf</th>
                <th>Bron</th>
                <th>Laatst gewijzigd</th>
              </tr>
            </thead>
            <tbody>
              {calc.usedFactors.map((f) => (
                <tr key={f.id}>
                  <td>
                    <Link href={`/co2/factoren/${f.carrierId}`}>{f.carrier}</Link>
                  </td>
                  <td>{f.unit}</td>
                  <td className="text-right tabular-nums">{g(f.wtw)}</td>
                  <td className="text-right tabular-nums">{g(f.ttw)}</td>
                  <td>{formatDate(f.validFrom)}</td>
                  <td className="text-xs">{f.source ?? <span className="text-amber-700">geen bron vermeld</span>}</td>
                  <td className="text-xs">
                    {f.lastChange ? `${formatDateTime(f.lastChange.createdAt)} door ${f.lastChange.user?.name ?? "onbekend"}` : formatDateTime(f.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 4. Per emissiestroom */}
      <section className="card mb-4">
        <h2 className="mb-1">Berekening per emissiestroom</h2>
        <p className="mb-3 text-sm text-neutral-600">
          Klik op een emissiestroom voor alle verbruiksregels met elke rekenstap (voor de PDF eerst &ldquo;Alle verbruiksregels uitklappen&rdquo;). Steekproef
          voor de auditor: kies een regel, vergelijk de hoeveelheid met de bron (factuur, tankpas, meterstand) en reken de uitstoot na met de formule hierboven.
        </p>
        <div className="space-y-3">
          {calc.streams.map((s) => {
            const single = new Set(s.records.map((r) => r.factorKg)).size === 1 ? s.records[0]?.factorKg : null;
            return (
              <details key={s.key} open={showAll} className="print-keep rounded-lg border border-neutral-200">
                <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1 px-3 py-2 text-sm">
                  <span className="font-semibold">{s.name}</span>
                  <span className="text-xs text-neutral-500">{SCOPE_NAME[s.scope]}</span>
                  <span className="ml-auto tabular-nums">
                    {qty(s.allocated)} {s.unit}
                    {single !== null && single !== undefined && <> × {g(single)} g</>} = <strong>{t(s.kg)} t</strong>
                  </span>
                  {s.missing > 0 && <span className="text-xs text-amber-700">{s.missing} zonder factor</span>}
                </summary>
                <div className="overflow-x-auto border-t border-neutral-100">
                  <table
                    className="table"
                    data-export-name={s.name}
                    data-export-caption={`${s.name} (${SCOPE_NAME[s.scope]}): ${qty(s.allocated)} ${s.unit}${single !== null && single !== undefined ? ` × ${g(single)} g` : ""} = ${t(s.kg)} t CO2`}
                  >
                    <thead>
                      <tr>
                        <th>Periode</th>
                        <th className="text-right">Hoeveelheid</th>
                        <th className="text-right">Grens</th>
                        <th className="text-right">Deel in {year}</th>
                        <th className="text-right">Toegerekend</th>
                        <th className="text-right">Factor (g)</th>
                        <th className="text-right">Uitstoot (kg)</th>
                        <th>Herkomst</th>
                        <th>Ingevoerd</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.records.map((r) => (
                        <tr key={r.id} className="align-top">
                          <td className="whitespace-nowrap">
                            <Link href={`/co2/verbruik/${r.id}`}>
                              {formatDate(r.periodStart)} – {formatDate(r.periodEnd)}
                            </Link>
                          </td>
                          <td className="text-right tabular-nums">
                            {qty(r.quantity)} {s.unit}
                          </td>
                          <td className="text-right tabular-nums">
                            {nl(r.boundaryPct, 0)}%{r.organisation && <div className="text-xs text-neutral-500">{r.organisation}</div>}
                          </td>
                          <td className="text-right tabular-nums">{pct(r.fraction)}</td>
                          <td className="text-right tabular-nums">{qty(r.allocated)}</td>
                          <td className="text-right tabular-nums">
                            {g(r.factorKg)}
                            <div className="text-xs whitespace-nowrap text-neutral-500">per {formatDate(r.factorDate)}</div>
                          </td>
                          <td className="text-right font-medium tabular-nums">
                            {r.kg === null ? <span className="text-amber-700">geen factor</span> : nl(r.kg, 1)}
                          </td>
                          <td className="text-xs">
                            {r.source}
                            <RichText className="text-neutral-500" text={r.description} />
                            {r.location && <div className="text-neutral-500">{r.location}</div>}
                          </td>
                          <td className="text-xs whitespace-nowrap">
                            {r.createdBy ?? "—"}
                            <div className="text-neutral-500">{formatDate(r.createdAt)}</div>
                            {r.updatedAt.getTime() - r.createdAt.getTime() > 60_000 && (
                              <div className="text-neutral-500">gewijzigd {formatDate(r.updatedAt)}</div>
                            )}
                          </td>
                        </tr>
                      ))}
                      <tr className="bg-neutral-50 font-semibold">
                        <td>Totaal</td>
                        <td className="text-right tabular-nums">{qty(s.quantity)}</td>
                        <td />
                        <td />
                        <td className="text-right tabular-nums">{qty(s.allocated)}</td>
                        <td />
                        <td className="text-right tabular-nums">{nl(s.kg, 1)}</td>
                        <td colSpan={2} className="text-xs font-normal text-neutral-500">
                          = {t(s.kg)} t CO2
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </details>
            );
          })}
        </div>
      </section>

      {/* 5. Herkomst en audittrail */}
      <section className="card mb-4">
        <h2 className="mb-2">Herkomst en wijzigingen</h2>
        <ul className="space-y-1 text-sm">
          {calc.imports.length ? (
            calc.imports.map((i, k) => (
              <li key={k}>
                {formatDateTime(i.createdAt)} — {i.summary} <span className="text-neutral-500">(door {i.user?.name ?? "onbekend"})</span>
              </li>
            ))
          ) : (
            <li className="text-neutral-500">Nog niet ingelezen uit het CO2-dashboard.</li>
          )}
        </ul>
        <p className="mt-3 text-sm text-neutral-700">
          Elke wijziging aan verbruik, emissiefactoren, organisatiegrens, kengetallen en instellingen staat met datum, persoon en oude → nieuwe waarde in het{" "}
          <Link href="/co2/logboek">CO2-logboek</Link>. De onzekerheden en verbeterpunten per datastroom staan in het{" "}
          <Link href="/co2/dkmp">datakwaliteitsmanagementplan (DKMP)</Link>; de automatische controles (ontbrekende maanden of factoren, grote verschillen met
          vorig jaar) bij de <Link href={`/co2/inventaris?jaar=${year}`}>emissie-inventaris</Link>.
        </p>
      </section>
    </>
  );
}
