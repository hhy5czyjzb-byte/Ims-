import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { EMISSION_TYPE_LABEL } from "@/lib/co2";
import { latestDataYear } from "@/lib/co2-data";
import { emissionSummary, fuelSummary, majorEnergyStreams, pipeTable, reportImageUrl } from "@/lib/co2-report";
import { Chapter, Empty, FigureFrame, Invalshoek, PdcaFigure, Rich, Section } from "./report-blocks";
import { FixedPhotoControl } from "./fixed-photo";
import { approveReport, saveReportPdca, saveReportSignature } from "./actions";
import { Disclosure, Field } from "@/components/ui";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { dateToInput } from "@/lib/co2-report";
import { migrateReportPhotos } from "@/lib/co2-report-migrate";
import { fromSnapshot, loadReportData } from "@/lib/co2-report-snapshot";
import { logAudit } from "@/lib/audit";
import { formatDate } from "@/lib/format";
import { PageHeader } from "@/components/page-header";
import { ChartCard } from "@/components/charts";
import { Co2Nav } from "@/components/co2-nav";
import { FleetFigure, FuelPerYear, GroupDonut } from "@/components/co2-charts";
import { RichTextarea } from "@/components/rich-textarea";
import { RichText } from "@/components/rich-text";
import { richToPlain } from "@/lib/rich-text";

export const metadata = { title: "CO2-jaarverslag" };

const t2 = (kg: number) => (kg / 1000).toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const t1 = (kg: number) => (kg / 1000).toLocaleString("nl-NL", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const gj = (v: number) => v.toLocaleString("nl-NL", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pc = (v: number, d = 1) => `${(Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toLocaleString("nl-NL", { minimumFractionDigits: d, maximumFractionDigits: d })}%`;

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ jaar?: string; versie?: string; concept?: string }> }) {
  const user = await requireUser();
  await migrateReportPhotos(); // eenmalig: oudere foto-plekken naar de tekst
  const sp = await searchParams;
  const year = Number(sp.jaar) >= 2000 && Number(sp.jaar) <= 2100 ? Number(sp.jaar) : await latestDataYear();
  // Vastgestelde versies van dit jaar; standaard de geldende vaststelling, met ?concept=1 het (bewerkbare) concept.
  const versions = await prisma.co2ReportVersion.findMany({
    where: { year },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, approvedAt: true, approvedByText: true, note: true, createdAt: true },
  });
  const approvedVersion = versions.find((v) => v.status === "APPROVED") ?? null;
  const viewed = sp.versie ? (versions.find((v) => v.id === sp.versie) ?? null) : sp.concept ? null : approvedVersion;
  const frozen = viewed ? await prisma.co2ReportVersion.findUnique({ where: { id: viewed.id }, select: { snapshot: true } }) : null;
  const data = frozen ? fromSnapshot(JSON.stringify(frozen.snapshot)) : await loadReportData(year);
  if (viewed)
    await logAudit({ user, action: "VIEW", entityType: "Co2ReportVersion", entityId: viewed.id, summary: `Vastgesteld CO2-jaarverslag ${year} bekeken` });
  // Een vastgestelde versie is alleen-lezen.
  const canEdit = !viewed && can(user.role, "co2.manage");
  const canApprove = !viewed && can(user.role, "co2report.approve");
  const { inv, progress, plan, texts, fleetManual, fleetVehicles, img, figs } = data;
  const years = progress.map((p) => p.year);
  const fuel = fuelSummary(
    progress.map((p) => ({ year: p.year, lines: p.lines })),
    year,
  );
  const totals = progress.map((p) => ({ year: p.year, kg: p.totalKg, scope1: p.byScope[1], scope2: p.byScope[2], bt: p.byScope[3] }));
  const emission = emissionSummary(totals, year);
  const energyByGroup = new Map<string, number>();
  for (const l of inv.lines) energyByGroup.set(l.group, (energyByGroup.get(l.group) ?? 0) + (l.gj ?? 0));
  const by = (s: 1 | 2 | 3) => inv.lines.filter((l) => l.scope === s);
  const perFte = inv.fte ? inv.totalKg / 1000 / inv.fte : null;
  const { calc, pva, target, baseYear, targetYear, measures } = plan;
  const topMeasures = [...calc.measures]
    .filter((m) => m.kg > 0)
    .sort((a, b) => b.kg - a.kg)
    .slice(0, 5)
    .map((m) => ({ r: m, a: measures.find((x) => x.id === m.id)! }));
  const streams = new Map<string, { name: string; scope: 1 | 2 | 3; unit: string }>();
  for (const y of progress) for (const l of y.lines) streams.set(`${l.carrierId}|${l.scope}`, { name: l.name, scope: l.scope, unit: l.unit });
  const rows = [...streams.entries()].sort((a, b) => a[1].scope - b[1].scope || a[1].name.localeCompare(b[1].name, "nl"));
  const valOf = (y: (typeof progress)[number], k: string, f: "kg" | "gj") => {
    const l = y.lines.find((x) => `${x.carrierId}|${x.scope}` === k);
    return l ? (f === "kg" ? l.kg : (l.gj ?? 0)) : 0;
  };
  const scopePct = (s: 1 | 2) => calc.scopes.find((x) => x.scope === s)!.totalPct;
  const energyPct = pva.target?.totalGjPct ?? calc.energyTotalPct;
  const majorStreams = majorEnergyStreams(inv.lines.filter((l) => l.gj !== null).map((l) => ({ name: l.name, gj: l.gj! })));

  const ScopeTable = ({ s, title }: { s: 1 | 2 | 3; title: string }) => (
    <table className="table mb-3" data-export-name={title}>
      <thead>
        <tr>
          <th>{title}</th>
          <th className="text-right">Aantal</th>
          <th>Eenheid</th>
          <th className="text-right">Factor (g CO2/eenheid)</th>
          <th className="text-right">Uitstoot (t CO2)</th>
          <th className="text-right">Aandeel</th>
        </tr>
      </thead>
      <tbody>
        {by(s).map((l) => (
          <tr key={l.carrierId}>
            <td>{l.name}</td>
            <td className="text-right tabular-nums">{l.quantity.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}</td>
            <td>{l.unit}</td>
            <td className="text-right tabular-nums">{l.factorKg === null ? "—" : (Math.round(l.factorKg * 1000) || 0).toLocaleString("nl-NL")}</td>
            <td className="text-right tabular-nums">{t1(l.kg)}</td>
            <td className="text-right tabular-nums">{inv.totalKg ? pc((l.kg / inv.totalKg) * 100, 0) : "—"}</td>
          </tr>
        ))}
        <tr className="bg-neutral-50 font-semibold">
          <td colSpan={4} className="text-right">
            Totaal {title.toLowerCase()}
          </td>
          <td className="text-right tabular-nums">{t1(inv.byScope[s])}</td>
          <td className="text-right tabular-nums">{inv.totalKg ? pc((inv.byScope[s] / inv.totalKg) * 100, 0) : "—"}</td>
        </tr>
      </tbody>
    </table>
  );

  return (
    <>
      <span hidden data-export-title={`CO2-jaarverslag ${year}`} />
      <PageHeader
        title="CO2-prestatieladder"
        description={`CO2-jaarverslag ${year}, opgebouwd zoals het jaarverslag voor de CO2-prestatieladder: cijfers, tabellen en grafieken uit het IMS, aangevuld met de vaste teksten. Afdrukken als PDF of downloaden als Word.`}
      />
      <Co2Nav />

      <form className="mb-4 flex flex-wrap items-end gap-2 print:hidden">
        <label className="block">
          <span className="label">Verslagjaar</span>
          <select name="jaar" defaultValue={year} className="input">
            {Array.from({ length: 8 }, (_, i) => new Date().getUTCFullYear() - i).map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </label>
        <button className="btn-secondary">Tonen</button>
        {canEdit && (
          <Link href="/co2/rapportage/teksten" className="btn-secondary">
            Teksten van het verslag invullen
          </Link>
        )}
      </form>

      {/* Status: concept of vastgesteld (zoals de contextanalyse) */}
      <section className="card mb-6 text-sm print:hidden">
        {viewed ? (
          <div className={`rounded-md px-3 py-2 ${viewed.status === "APPROVED" ? "bg-green-50 text-green-900" : "bg-neutral-100 text-neutral-700"}`}>
            <strong>
              {viewed.status === "APPROVED" ? "Vastgestelde versie" : "Eerdere vastgestelde versie (vervangen)"} — vastgesteld op{" "}
              {formatDate(viewed.approvedAt)} door {viewed.approvedByText}.
            </strong>{" "}
            Deze versie is bevroren: cijfers, grafieken, teksten en foto&apos;s blijven zoals bij de vaststelling (bewijs) en kunnen niet meer worden gewijzigd.
            {viewed.note && <div className="mt-1 text-xs">Opmerking: {richToPlain(viewed.note)}</div>}
            {can(user.role, "co2.manage") && (
              <div className="mt-2">
                <Link href={`/co2/rapportage?jaar=${year}&concept=1`} className="btn-secondary">
                  Concept {year} bekijken en bewerken →
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-md bg-sky-50 px-3 py-2 text-sky-900">
            <strong>Concept {year}</strong> — cijfers en teksten zijn live en kunnen nog veranderen.
            {approvedVersion ? (
              <>
                {" "}
                Er is een vastgestelde versie van {formatDate(approvedVersion.approvedAt)}:{" "}
                <Link href={`/co2/rapportage?jaar=${year}`}>vastgestelde versie bekijken</Link>. Opnieuw vaststellen vervangt die.
              </>
            ) : (
              <> Nog niet vastgesteld.</>
            )}
          </div>
        )}
        {canApprove && (
          <div className="mt-3">
            <Disclosure compact summary={`CO2-jaarverslag ${year} vaststellen`}>
              <Form action={approveReport.bind(null, year)} className="flex flex-wrap items-end gap-3">
                <Field label="Vastgesteld op">
                  <input name="approvedAt" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} className="input" />
                </Field>
                <Field label="Vastgesteld door">
                  <input name="approvedByText" required defaultValue="Directie" maxLength={200} className="input w-64" />
                </Field>
                <Field label="Opmerking (optioneel)">
                  <RichTextarea rows={1} name="note" maxLength={2000} className="w-72" />
                </Field>
                <SubmitButton>Vaststellen</SubmitButton>
              </Form>
              <p className="mt-2 text-xs text-neutral-500">
                De app bewaart een momentopname van dit verslag: alle cijfers, grafieken, teksten, foto&apos;s en figuurinstellingen zoals ze nu zijn. Die
                verandert daarna niet meer, ook niet als er later verbruik, een factor of een tekst wijzigt.
                {approvedVersion && " De huidige vastgestelde versie krijgt de status 'vervangen' en blijft te bekijken."}
              </p>
            </Disclosure>
          </div>
        )}
        {versions.length > 0 && (
          <div className="mt-3 border-t border-neutral-100 pt-2">
            <div className="mb-1 text-xs font-semibold text-neutral-500 uppercase">Versies {year}</div>
            <ul className="space-y-0.5 text-xs">
              {!viewed ? (
                <li className="font-semibold">▸ Concept (live) — u bekijkt deze</li>
              ) : (
                <li>
                  <Link href={`/co2/rapportage?jaar=${year}&concept=1`}>Concept (live)</Link>
                </li>
              )}
              {versions.map((v) => (
                <li key={v.id} className={viewed?.id === v.id ? "font-semibold" : ""}>
                  {viewed?.id === v.id ? "▸ " : ""}
                  <Link href={`/co2/rapportage?jaar=${year}&versie=${v.id}`}>
                    Vastgesteld op {formatDate(v.approvedAt)} door {v.approvedByText}
                  </Link>{" "}
                  <span className="text-neutral-500">{v.status === "APPROVED" ? "(geldend)" : "(vervangen)"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Voorblad */}
      <section className="relative mb-6 overflow-hidden rounded-2xl border border-neutral-200 bg-white px-8 py-10 print:flex print:min-h-[200mm] print:flex-col print:justify-center">
        <div className="absolute -top-16 -right-16 size-64 rounded-full bg-brand-red/10" aria-hidden />
        <div className="absolute right-28 -bottom-20 size-44 rounded-full bg-brand-grey-light/50" aria-hidden />
        <div className="absolute top-0 left-0 h-full w-1.5 bg-brand-red" aria-hidden />
        <div className="relative">
          {img.cover && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={reportImageUrl(img.cover)} alt="" className="mb-8 h-56 w-full rounded-[2.5rem] rounded-tr-[7rem] object-cover sm:h-80 print:h-[105mm]" />
          )}
          {canEdit && <FixedPhotoControl slot="cover" hasPhoto={!!img.cover} className="mb-4 block" />}
          <div className="inline-block rounded-full bg-brand-red px-3 py-1 text-xs font-semibold tracking-widest text-white uppercase">
            CO2-prestatieladder · trede 1
          </div>
          <h2 className="mt-4 text-4xl font-bold text-neutral-900">CO2-jaarverslag {year}</h2>
          <p className="mt-1 text-xl text-brand-red-dark">Rouwmaat Groep</p>
          {texts.publication && <p className="mt-1 text-sm text-neutral-500">{texts.publication}</p>}
          <p className={`mt-2 inline-block rounded px-2 py-0.5 text-xs font-semibold ${viewed ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-800"}`}>
            {viewed ? `Vastgesteld op ${formatDate(viewed.approvedAt)} door ${viewed.approvedByText}` : "Concept — niet vastgesteld"}
          </p>
          <div className="mt-8 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [t1(inv.totalKg), "t CO2 totaal"],
              [t1(inv.byScope[1]), "t CO2 scope 1"],
              [t1(inv.byScope[2]), "t CO2 scope 2"],
              [perFte === null ? "—" : perFte.toLocaleString("nl-NL", { maximumFractionDigits: 2 }), "t CO2 per FTE"],
            ].map(([v, l], i) => (
              <div key={l} className={`rounded-lg border-l-4 bg-neutral-50 px-3 py-2 ${i === 0 ? "border-brand-red" : "border-brand-grey-dark"}`}>
                <div className={`text-2xl font-bold tabular-nums ${i === 0 ? "text-brand-red-dark" : "text-neutral-900"}`}>{v}</div>
                <div className="text-xs text-neutral-500">{l}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <nav className="card mb-6 text-sm print:hidden" aria-label="Inhoud">
        <div className="mb-2 font-semibold">Inhoud</div>
        <ol className="grid gap-1 sm:grid-cols-2">
          {[
            ["#leeswijzer", "Leeswijzer"],
            ["#statement", "Management statement & energiebeleid"],
            ["#organisatie", "Algemene eisen: organisatie, planning, wetgeving en risico's"],
            ["#a", "Invalshoek A — CO2-uitstoot en energieverbruik"],
            ["#energiebeoordeling", "Energiebeoordeling, conclusies en flexibiliteit"],
            ["#b", "Invalshoek B — Doelstellingen, plan van aanpak en voortgang"],
            ["#c", "Invalshoek C — Sleutelpersonen en communicatie"],
            ["#d", "Invalshoek D — Samenwerking"],
          ].map(([href, label]) => (
            <li key={href}>
              <a href={href}>{label}</a>
            </li>
          ))}
        </ol>
      </nav>

      <Chapter id="leeswijzer" title="Leeswijzer" newPage={false} />
      <Section>
        <Rich
          images={img}
          value={texts.readingGuide}
          field="readingGuide"
          canEdit={canEdit}
          empty="Nog geen leeswijzer (opbouw van het verslag en de ondersteunende documenten)."
        />
      </Section>

      <Chapter id="statement" title="Management statement & energiebeleid" />
      <Section>
        <Rich
          value={texts.statement}
          field="statement"
          canEdit={canEdit}
          empty="Nog geen managementstatement en energiebeleid."
          className={/<img/.test(texts.statement) ? "" : "lg:columns-2 lg:gap-8 [&>*]:break-inside-avoid"}
        />
        {(texts.statementName || texts.statementDate || img.signature || canEdit) && (
          <table className="mt-5 w-full max-w-xl text-sm">
            <tbody>
              <tr className="text-xs text-neutral-500 uppercase">
                <td className="pr-4">Datum</td>
                <td className="pr-4">Naam</td>
                <td>Handtekening</td>
              </tr>
              <tr className="font-medium">
                <td className="pr-4 pt-1">{texts.statementDate}</td>
                <td className="pr-4 pt-1">{texts.statementName}</td>
                <td className="border-b border-neutral-400 pt-1">
                  {img.signature && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={reportImageUrl(img.signature)} alt="Handtekening" className="h-12 w-auto" />
                  )}
                  {canEdit && <FixedPhotoControl slot="signature" hasPhoto={!!img.signature} className="mt-1" />}
                </td>
              </tr>
            </tbody>
          </table>
        )}
        {canEdit && (
          <div className="mt-2 print:hidden">
            <Disclosure compact summary="Datum en naam wijzigen">
              <Form key={`${texts.statementDate}|${texts.statementName}`} action={saveReportSignature} className="flex flex-wrap items-end gap-3">
                <Field label="Datum ondertekening">
                  <input name="statementDate" type="date" defaultValue={dateToInput(texts.statementDate)} className="input" />
                </Field>
                <Field label="Naam (directie)">
                  <input name="statementName" defaultValue={texts.statementName} maxLength={200} className="input w-64" />
                </Field>
                <SubmitButton>Opslaan</SubmitButton>
              </Form>
            </Disclosure>
          </div>
        )}
      </Section>

      <Chapter id="organisatie" kicker="Algemene eisen" title="Organisatie" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Organisatiebeschrijving">
          <Rich images={img} value={texts.organisation} field="organisation" canEdit={canEdit} empty="Nog geen beschrijving van de organisatie." />
        </Section>
        <Section title="Organisatiegrens">
          <Rich
            images={img}
            value={texts.boundary}
            field="boundary"
            canEdit={canEdit}
            empty="Nog geen beschrijving van de organisatiegrens en de entiteiten."
          />
        </Section>
      </div>
      <Section title="Planning" className="break-inside-avoid-page">
        <Rich
          images={img}
          value={texts.planning}
          field="planning"
          canEdit={canEdit}
          empty="Beschrijf hoe het energie- en CO2-managementsysteem volgens de PDCA-cyclus werkt."
        />
        {(texts.pdcaPlan || texts.pdcaDo || texts.pdcaCheck || texts.pdcaAct || texts.planning || canEdit) && (
          <FigureFrame id="pdca" figs={figs} canEdit={canEdit}>
            <PdcaFigure plan={texts.pdcaPlan} doText={texts.pdcaDo} check={texts.pdcaCheck} act={texts.pdcaAct} />
          </FigureFrame>
        )}
        {canEdit && (
          <div className="mt-2 print:hidden">
            <Disclosure compact summary="PDCA-teksten bewerken">
              <Form
                key={[texts.pdcaPlan, texts.pdcaDo, texts.pdcaCheck, texts.pdcaAct].join("|")}
                action={saveReportPdca}
                className="grid gap-3 sm:grid-cols-2"
              >
                {(
                  [
                    ["pdcaAct", "Act"],
                    ["pdcaPlan", "Plan"],
                    ["pdcaCheck", "Check"],
                    ["pdcaDo", "Do"],
                  ] as const
                ).map(([k, l]) => (
                  <Field key={k} label={l}>
                    <textarea name={k} rows={3} maxLength={1000} defaultValue={texts[k]} className="input" />
                  </Field>
                ))}
                <div className="sm:col-span-2">
                  <SubmitButton>PDCA-teksten opslaan</SubmitButton>
                  <span className="ml-3 text-xs text-neutral-500">Elke regel wordt een aparte regel in het figuur.</span>
                </div>
              </Form>
            </Disclosure>
          </div>
        )}
      </Section>
      <Section title="Wetgeving en risicobeheer">
        <Rich
          value={texts.legalRisk}
          field="legalRisk"
          canEdit={canEdit}
          empty="Beschrijf hoe wet- en regelgeving en risico's en kansen voor het CO2-managementsysteem worden bewaakt."
        />
        <p className="mt-2 text-xs text-neutral-500 print:hidden">
          In het IMS: <Link href="/wetgeving">wet- en regelgeving</Link> · <Link href="/risicos">risico&apos;s en kansen</Link>
        </p>
      </Section>
      <Section title="CO2-prestatieladder projecten">
        <Rich
          images={img}
          value={texts.projects}
          field="projects"
          canEdit={canEdit}
          empty="Geef aan of er in het verslagjaar projecten met gunningvoordeel liepen."
        />
      </Section>

      <Invalshoek id="a" letter="A" title="Waar staan we nu?" subtitle="CO2-uitstoot en energieverbruik" />
      <Section title={`CO2-footprint scope 1 & 2 — ${year}`}>
        {texts.footprintText ? (
          <Rich images={img} value={texts.footprintText} field="footprintText" canEdit={canEdit} className="mb-3" />
        ) : (
          <p className="mb-3 text-sm text-neutral-700">
            De CO2-footprint is opgesteld conform het GHG-protocol, met {EMISSION_TYPE_LABEL[inv.type].toLowerCase()}-emissiefactoren. {emission.join(" ")}
          </p>
        )}
        {!texts.footprintText && (
          <Rich images={img} value="" field="footprintText" canEdit={canEdit} editLabel="Eigen tekst invullen (vervangt de automatische tekst)" />
        )}
        <div className="overflow-x-auto">
          <ScopeTable s={1} title="Scope 1" />
          <ScopeTable s={2} title="Scope 2 (market based)" />
          {by(3).length > 0 && <ScopeTable s={3} title="Zakelijk reizen (business travel)" />}
        </div>
        <p className="text-sm font-semibold">Totale emissies scope 1, 2 en zakelijk reizen: {t2(inv.totalKg)} t CO2</p>
        <p className="mt-1 text-xs print:hidden">
          <Link href={`/co2/berekening?jaar=${year}`}>Hoe is dit berekend? Verantwoording per verbruiksregel →</Link>
        </p>
        {inv.locationBased && (
          <div className="mt-3 overflow-x-auto">
            <table className="table" data-export-name="Location based">
              <thead>
                <tr>
                  <th>Scope 2 (location based)</th>
                  <th className="text-right">Aantal</th>
                  <th>Eenheid</th>
                  <th className="text-right">Factor (g CO2/eenheid)</th>
                  <th className="text-right">Uitstoot (t CO2)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Elektriciteitsverbruik - gridmix (NL)</td>
                  <td className="text-right tabular-nums">{Math.round(inv.locationBased.kwh).toLocaleString("nl-NL")}</td>
                  <td>kWh</td>
                  <td className="text-right tabular-nums">{inv.locationBased.factorKg === null ? "—" : Math.round(inv.locationBased.factorKg * 1000)}</td>
                  <td className="text-right tabular-nums">{inv.locationBased.kg === null ? "—" : t1(inv.locationBased.kg)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </Section>
      <div className="grid gap-4 lg:grid-cols-2">
        <FigureFrame id="footprintDonut" figs={figs} canEdit={canEdit}>
          <ChartCard title={`CO2-footprint scope 1 & 2 — ${year}`} subtitle="t CO2 per groep, heel jaar">
            <GroupDonut items={inv.groups.map((g) => ({ group: g.group, value: g.kg / 1000 }))} unit=" t" centerLabel="t CO2" decimals={1} />
          </ChartCard>
        </FigureFrame>
        <FigureFrame id="energyDonut" figs={figs} canEdit={canEdit}>
          <ChartCard title={`Figuur M2. Energiebalans — ${year}`} subtitle="GJ per groep, heel jaar">
            <GroupDonut items={[...energyByGroup.entries()].map(([group, value]) => ({ group, value }))} unit=" GJ" centerLabel="GJ" />
          </ChartCard>
        </FigureFrame>
      </div>
      <Section title="Energiebalans">
        <div className="overflow-x-auto">
          <table className="table" data-export-name="Energiebalans">
            <thead>
              <tr>
                <th>Emissiestroom</th>
                <th className="text-right">Aantal</th>
                <th>Eenheid</th>
                <th className="text-right">GJ per eenheid</th>
                <th className="text-right">GJ</th>
                <th className="text-right">Aandeel</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines
                .filter((l) => l.gj !== null)
                .map((l) => (
                  <tr key={`${l.carrierId}${l.scope}`}>
                    <td>{l.name}</td>
                    <td className="text-right tabular-nums">{l.quantity.toLocaleString("nl-NL", { maximumFractionDigits: 1 })}</td>
                    <td>{l.unit}</td>
                    <td className="text-right tabular-nums">{l.quantity ? (l.gj! / l.quantity).toLocaleString("nl-NL", { maximumFractionDigits: 5 }) : "—"}</td>
                    <td className="text-right tabular-nums">{gj(l.gj!)}</td>
                    <td className="text-right tabular-nums">{inv.energyTotalGJ ? pc((l.gj! / inv.energyTotalGJ) * 100, 0) : "—"}</td>
                  </tr>
                ))}
              <tr className="bg-neutral-50 font-semibold">
                <td colSpan={4} className="text-right">
                  Totaal energieverbruik
                </td>
                <td className="text-right tabular-nums">{gj(inv.energyTotalGJ)}</td>
                <td className="text-right">100%</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Niet-CO2-broeikasgassen">
        <Rich
          images={img}
          value={texts.nonCo2}
          field="nonCo2"
          canEdit={canEdit}
          empty="Geef aan of er niet-CO2-broeikasgassen (bijv. koelgassen) in de organisatie zijn."
        />
      </Section>

      <Chapter id="energiebeoordeling" kicker="Invalshoek A" title="Energiebeoordeling" />
      <Section>
        <Rich
          images={img}
          value={texts.energyReview}
          field="energyReview"
          canEdit={canEdit}
          empty="Licht toe hoe is onderzocht waar de meeste energie wordt verbruikt."
        />
        <p className="mt-3 mb-2 text-sm font-medium">Emissiestromen die in {year} samen verantwoordelijk zijn voor ten minste 80% van het energieverbruik:</p>
        {majorStreams.length ? (
          <ol className="space-y-1.5">
            {majorStreams.map((m, i) => (
              <li key={m.name} className="flex items-center gap-3 rounded-lg bg-neutral-50 px-3 py-2 text-sm">
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-red text-xs font-bold text-white">{i + 1}</span>
                <span className="flex-1 font-medium">{m.name}</span>
                <span className="tabular-nums">{gj(m.gj)} GJ</span>
                <span className="w-24 text-right text-neutral-500 tabular-nums">
                  {pc(m.pct)} (cum. {pc(m.cumPct, 0)})
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-neutral-500">Nog geen energieverbruik in GJ.</p>
        )}
      </Section>
      <Section title="Brandstofgebruik">
        {texts.fuelText ? (
          <Rich images={img} value={texts.fuelText} field="fuelText" canEdit={canEdit} className="mb-3" />
        ) : (
          <p className="mb-3 text-sm leading-relaxed text-neutral-800">{fuel.sentences.join(" ") || "Nog geen brandstofverbruik in liters."}</p>
        )}
        {!texts.fuelText && <Rich images={img} value="" field="fuelText" canEdit={canEdit} editLabel="Eigen tekst invullen (vervangt de automatische tekst)" />}
        <FigureFrame id="fuelChart" figs={figs} canEdit={canEdit}>
          <ChartCard title="Brandstofverbruik per jaar" subtitle="liter per energiedrager" className="border-0 p-0 shadow-none">
            <FuelPerYear perYear={fuel.perYear} carriers={fuel.carriers} />
          </ChartCard>
        </FigureFrame>
      </Section>
      <Section title="Vrachtwagenpark" className="break-inside-avoid-page">
        <Rich
          images={img}
          value={texts.truckText}
          field="truckText"
          canEdit={canEdit}
          empty="Beschrijf de ontwikkeling van het vrachtwagenpark (brandstof, Euroklasse)."
          className="mb-4"
        />
        <FigureFrame id="fleetV1" figs={figs} canEdit={canEdit}>
          <ChartCard
            title="Figuur V1. Overzicht milieuclassificaties per jaar"
            subtitle="Aantal vrachtwagens per Euroklasse"
            className="border-0 p-0 shadow-none"
          >
            <FleetFigure kind="EURO" manual={fleetManual} vehicles={fleetVehicles} vehicleType="TRUCK" />
          </ChartCard>
        </FigureFrame>
      </Section>
      <Section title="Wagenpark" className="break-inside-avoid-page">
        <Rich
          images={img}
          value={texts.fleetText}
          field="fleetText"
          canEdit={canEdit}
          empty="Beschrijf de samenstelling en ontwikkeling van het wagenpark."
          className="mb-4"
        />
        <FigureFrame id="fleetV3" figs={figs} canEdit={canEdit}>
          <ChartCard title="Figuur V3. Brandstoftypes wagenpark" subtitle="Aantal voertuigen per brandstoftype" className="border-0 p-0 shadow-none">
            <FleetFigure kind="FUEL" manual={fleetManual} vehicles={fleetVehicles} />
          </ChartCard>
        </FigureFrame>
      </Section>
      <Section title="Conclusies, aanbevelingen en genomen maatregelen" className="print:break-before-page">
        <Rich images={img} value={texts.conclusions} field="conclusions" canEdit={canEdit} empty="Nog geen conclusies en aanbevelingen." />
      </Section>
      <Section title="Flexibiliteit van het energiesysteem">
        <Rich
          value={texts.flexibility}
          field="flexibility"
          canEdit={canEdit}
          empty="Beschrijf hoe de organisatie bijdraagt aan een flexibel energiesysteem (netcongestie, slim laden)."
        />
      </Section>

      <Invalshoek id="b" letter="B" title="Van inzicht naar reductie" subtitle="Onze doelstellingen en actieplan" />
      <Section title="Algemene uitleg strategie">
        <Rich images={img} value={texts.strategy} field="strategy" canEdit={canEdit} empty="Beschrijf de strategie om de CO2-uitstoot te verminderen." />
      </Section>
      <Section title="Korte termijn CO2-doelstellingen" className="break-inside-avoid-page">
        <Rich images={img} value={texts.co2TargetText} field="co2TargetText" canEdit={canEdit} className="mb-3" />
        <p className="mb-3 rounded-lg border-l-4 border-brand-red bg-neutral-50 px-4 py-3 text-base font-semibold text-neutral-900 italic">
          {pva.target?.text12 ?? pva.target?.textAll ?? target?.description ?? target?.title ?? "Nog geen doelstelling."}
        </p>
        <table className="table max-w-2xl">
          <thead>
            <tr>
              <th colSpan={2}>Subdoelstellingen CO2</th>
            </tr>
          </thead>
          <tbody>
            {([1, 2] as const).map((s) => (
              <tr key={s}>
                <td className="w-28 font-medium">Scope {s}</td>
                <td>
                  {pc(scopePct(s))} reductie in {targetYear} vergeleken met {baseYear}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>
      <Section title="Korte termijn energiedoelstellingen" className="break-inside-avoid-page">
        <Rich images={img} value={texts.energyTargetText} field="energyTargetText" canEdit={canEdit} className="mb-3" />
        <p className="mb-3 rounded-lg border-l-4 border-brand-red bg-neutral-50 px-4 py-3 text-base font-semibold text-neutral-900 italic">
          Rouwmaat Groep wil in {targetYear} het energieverbruik met {pc(energyPct, 0)} verminderen ten opzichte van {baseYear}.
        </p>
        {pipeTable(texts.energyGoals).length ? (
          <table className="table max-w-2xl">
            <thead>
              <tr>
                <th colSpan={2}>Subdoelstellingen energie</th>
              </tr>
            </thead>
            <tbody>
              {pipeTable(texts.energyGoals).map((r, i) => (
                <tr key={i} className="align-top">
                  <td className="w-44 font-medium">{r[0]}</td>
                  <td>{r.slice(1).join(" ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Empty text="Vul de subdoelstellingen energie in (zelf opwekken, opslag, duurzame energie)." canEdit={canEdit} />
        )}
      </Section>
      <Section title="Korte termijn strategie">
        <Rich
          images={img}
          value={texts.shortTermStrategy}
          field="shortTermStrategy"
          canEdit={canEdit}
          empty="Beschrijf de korte termijn strategie (laaghangend fruit, grootste emissiestromen)."
        />
      </Section>
      <Section title="Plan van aanpak" className="break-inside-avoid-page">
        {texts.planText ? (
          <Rich images={img} value={texts.planText} field="planText" canEdit={canEdit} />
        ) : topMeasures.length ? (
          <ol className="space-y-2">
            {topMeasures.map(({ r, a }, i) => (
              <li key={r.id} className="flex gap-3 rounded-lg border border-neutral-200 p-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-red text-sm font-bold text-white">{i + 1}</span>
                <div className="min-w-0">
                  <div className="font-semibold">
                    <Link href={`/co2/plan/${a.id}`}>{a.title}</Link>
                    <span className="ml-2 text-sm font-normal text-neutral-500">
                      −{t1(r.kg)} t CO2 ({pc(r.totalPct, 2)} van het totaal)
                    </span>
                  </div>
                  <RichText as="p" className="text-sm text-neutral-700" text={a.description} />
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-neutral-500">Nog geen maatregelen met een reductiepercentage.</p>
        )}
        {!texts.planText && (
          <Rich images={img} value="" field="planText" canEdit={canEdit} editLabel="Eigen tekst invullen (vervangt de vijf grootste maatregelen)" />
        )}
        <p className="mt-2 text-xs text-neutral-500 print:hidden">
          Alle maatregelen: <Link href="/co2/plan">plan van aanpak</Link> · berekening: <Link href="/co2/plan/berekening">berekening doelstelling</Link>
        </p>
      </Section>
      <Section title="Verantwoording doelstellingen">
        <Rich
          value={texts.justification}
          field="justification"
          canEdit={canEdit}
          empty="Licht toe waarom de doelstelling ambitieus en realistisch is (sectorgenoten, Trias Energetica)."
        />
      </Section>

      <Section title="Voortgang op de doelstellingen — scope 1 en 2" className="print:break-before-page">
        {texts.progressText ? (
          <Rich images={img} value={texts.progressText} field="progressText" canEdit={canEdit} className="mb-3" />
        ) : (
          <p className="mb-3 text-sm text-neutral-700">
            {emission.join(" ")}
            {year === baseYear &&
              ` ${year} is het basisjaar voor de huidige reductiedoelstelling; de voortgang ten opzichte van de doelstelling is vanaf verslagjaar ${year + 1} zichtbaar.`}
          </p>
        )}
        {!texts.progressText && (
          <Rich images={img} value="" field="progressText" canEdit={canEdit} editLabel="Eigen tekst invullen (vervangt de automatische tekst)" />
        )}
        <div className="overflow-x-auto">
          <table className="table" data-export-name="Voortgang CO2">
            <thead>
              <tr>
                <th>Emissiestroom (t CO2)</th>
                {years.map((y) => (
                  <th key={y} className="text-right">
                    {y}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {([1, 2, 3] as const).map((sc) => {
                const list = rows.filter(([, s]) => s.scope === sc);
                if (!list.length) return null;
                return [
                  ...list.map(([k, s]) => (
                    <tr key={k}>
                      <td>{s.name}</td>
                      {progress.map((p) => (
                        <td key={p.year} className="text-right tabular-nums">
                          {valOf(p, k, "kg") ? t2(valOf(p, k, "kg")) : "—"}
                        </td>
                      ))}
                    </tr>
                  )),
                  <tr key={`t${sc}`} className="bg-neutral-50 font-medium">
                    <td className="text-right">Totaal {sc === 3 ? "zakelijk reizen" : `scope ${sc}`}</td>
                    {progress.map((p) => (
                      <td key={p.year} className="text-right tabular-nums">
                        {t2(p.byScope[sc])}
                      </td>
                    ))}
                  </tr>,
                ];
              })}
              <tr className="bg-neutral-100 font-semibold">
                <td>Totale emissies</td>
                {progress.map((p) => (
                  <td key={p.year} className="text-right tabular-nums">
                    {t2(p.totalKg)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Section>
      <Section title="Voortgang energiedoelstelling">
        <div className="overflow-x-auto">
          <table className="table" data-export-name="Voortgang energie">
            <thead>
              <tr>
                <th>Emissiestroom (GJ)</th>
                {years.map((y) => (
                  <th key={y} className="text-right">
                    {y}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows
                .filter(([k]) => progress.some((p) => valOf(p, k, "gj")))
                .map(([k, s]) => (
                  <tr key={k}>
                    <td>{s.name}</td>
                    {progress.map((p) => (
                      <td key={p.year} className="text-right tabular-nums">
                        {valOf(p, k, "gj") ? gj(valOf(p, k, "gj")) : "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              <tr className="bg-neutral-100 font-semibold">
                <td>Totaal energieverbruik</td>
                {progress.map((p) => (
                  <td key={p.year} className="text-right tabular-nums">
                    {gj(p.energyTotalGJ)}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
        <Rich images={img} value={texts.energyProgressText} field="energyProgressText" canEdit={canEdit} className="mt-3" />
      </Section>
      <Section title="Vergelijking met sectorgenoten" className="print:break-before-page">
        <Rich images={img} value={texts.peersIntro} field="peersIntro" canEdit={canEdit} className="mb-3" />
        <Rich images={img} value={texts.peers} field="peers" canEdit={canEdit} empty="Vul de vergelijking met sectorgenoten in." />
        <Rich images={img} value={texts.peersText} field="peersText" canEdit={canEdit} className="mt-3" />
      </Section>

      <Invalshoek id="c" letter="C" title="CO2-bewustwording" subtitle="Binnen en buiten de organisatie" />
      <Section title="Sleutelpersonen">
        <Rich images={img} value={texts.keyPersonsIntro} field="keyPersonsIntro" canEdit={canEdit} className="mb-3" />
        <Rich images={img} value={texts.keyPersons} field="keyPersons" canEdit={canEdit} empty="Vul de sleutelpersonen in." />
        {texts.support && (
          <div className="mt-4 flow-root rounded-lg border-l-4 border-brand-red bg-neutral-50 px-4 py-3">
            <div className="mb-1 text-sm font-semibold text-brand-red-dark">Ondersteuning</div>
            <Rich images={img} value={texts.support} field="support" canEdit={canEdit} />
          </div>
        )}
        {!texts.support && <Rich images={img} value="" field="support" canEdit={canEdit} editLabel="Ondersteuning invullen" />}
      </Section>
      <Section title="Communicatieplan" className="print:break-before-page">
        <Rich
          images={img}
          value={texts.communication}
          field="communication"
          canEdit={canEdit}
          empty="Beschrijf hoe de interne en externe communicatie is geregeld."
        />
        {texts.channels && (
          <>
            <h4 className="mt-4 mb-2 font-semibold">Middelen</h4>
            <Rich images={img} value={texts.channels} field="channels" canEdit={canEdit} />
          </>
        )}
        {!texts.channels && <Rich images={img} value="" field="channels" canEdit={canEdit} editLabel="Middelen invullen" />}
        {texts.audienceExternal && (
          <>
            <h4 className="mt-4 mb-2 font-semibold">Externe doelgroep</h4>
            <Rich images={img} value={texts.audienceExternal} field="audienceExternal" canEdit={canEdit} />
          </>
        )}
        {!texts.audienceExternal && <Rich images={img} value="" field="audienceExternal" canEdit={canEdit} editLabel="Externe doelgroepen invullen" />}
        {texts.audienceInternal && (
          <>
            <h4 className="mt-4 mb-2 font-semibold">Interne doelgroep</h4>
            <Rich images={img} value={texts.audienceInternal} field="audienceInternal" canEdit={canEdit} />
          </>
        )}
        {!texts.audienceInternal && <Rich images={img} value="" field="audienceInternal" canEdit={canEdit} editLabel="Interne doelgroepen invullen" />}
      </Section>
      <Section title="Verantwoordelijke en planning">
        <Rich
          images={img}
          value={texts.commPlanning}
          field="commPlanning"
          canEdit={canEdit}
          empty="Vul per communicatiemiddel de planning en de verantwoordelijke in."
        />
      </Section>

      <Invalshoek id="d" letter="D" title="Samenwerking" subtitle="Inventarisatie kennis- en samenwerkingsbehoeftes" />
      <Section title="Inventarisatie kennis- en samenwerkingsbehoeftes">
        <Rich images={img} value={texts.collaboration} field="collaboration" canEdit={canEdit} empty="Beschrijf de kennis- en samenwerkingsbehoeftes." />
      </Section>
      <Section title="Samenwerkingsverbanden">
        {pipeTable(texts.partners).length ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {pipeTable(texts.partners).map((r, i) => (
              <li key={i} className="flex items-center gap-2 rounded-lg border-l-4 border-brand-red bg-neutral-50 px-3 py-2 text-sm font-medium">
                {r.join(" — ")}
              </li>
            ))}
          </ul>
        ) : (
          <Empty text="Vul de samenwerkingsverbanden in (één per regel)." canEdit={canEdit} />
        )}
        <Rich images={img} value={texts.partnersText} field="partnersText" canEdit={canEdit} className="mt-4" />
      </Section>

      <section className="mt-10 rounded-2xl border border-neutral-200 bg-white px-8 py-12 text-center print:break-before-page">
        {img.closing && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={reportImageUrl(img.closing)}
            alt=""
            className="mx-auto mb-8 h-56 w-full max-w-2xl rounded-[2.5rem] rounded-tr-[7rem] object-cover sm:h-80 print:h-[120mm]"
          />
        )}
        {canEdit && <FixedPhotoControl slot="closing" hasPhoto={!!img.closing} className="mb-6 justify-center" />}
        <div className="mx-auto mb-4 h-1 w-16 rounded bg-brand-red" aria-hidden />
        <h2 className="text-3xl font-bold text-neutral-900">Bedankt voor het lezen</h2>
        <Rich images={img} value={texts.closing} field="closing" canEdit={canEdit} className="mx-auto mt-3 max-w-xl text-base" />
        <p className="mt-6 text-xs text-neutral-500">
          Rouwmaat Groep · CO2-jaarverslag {year} · cijfers uit het IMS ({EMISSION_TYPE_LABEL[inv.type]}), stand{" "}
          {new Date().toLocaleDateString("nl-NL", { timeZone: "Europe/Amsterdam" })}
        </p>
      </section>
    </>
  );
}
