import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { formatDate } from "@/lib/format";
import { APP_VERSION_KEY, parseVersionState } from "@/lib/app-version";
import { MANUAL, searchManual, sectionAnchor } from "@/lib/manual";
import { PageHeader } from "@/components/page-header";
import { RichText } from "@/components/rich-text";
import { AppVersion } from "@/components/app-version";

export const metadata = { title: "Handleiding" };

export default async function ManualPage({ searchParams }: { searchParams: Promise<{ zoek?: string }> }) {
  await requireUser();
  const { zoek = "" } = await searchParams;
  const query = zoek.trim().slice(0, 100);
  const chapters = searchManual(query);
  const versions = parseVersionState((await prisma.appSetting.findUnique({ where: { key: APP_VERSION_KEY } }))?.value)?.history ?? [];
  const released = process.env.NEXT_PUBLIC_APP_RELEASED === "true";

  return (
    <>
      <PageHeader title="Handleiding" description="Uitleg over de werking van het IMS: wat elk onderdeel doet, wie wat mag en hoe je het gebruikt." />

      <form className="mb-6 flex flex-wrap items-end gap-2 print:hidden" role="search">
        <label className="block">
          <span className="label">Zoeken in de handleiding</span>
          <input name="zoek" defaultValue={query} className="input w-80 max-w-full" placeholder="bijv. toetsing, oorzaak, wachtwoord" />
        </label>
        <button className="btn-secondary">Zoeken</button>
        {query && (
          <Link href="/handleiding" className="btn-link">
            Alles tonen
          </Link>
        )}
      </form>

      {query && (
        <p className="mb-4 text-sm text-neutral-600">
          {chapters.length
            ? `${chapters.reduce((n, c) => n + c.sections.length, 0)} onderdelen gevonden voor "${query}".`
            : `Niets gevonden voor "${query}". Probeer een ander woord.`}
        </p>
      )}

      {!query && (
        <nav className="card mb-6" aria-label="Inhoud">
          <h2 className="mb-3">Inhoud</h2>
          <ol className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
            {MANUAL.map((c, i) => (
              <li key={c.id} className="text-sm">
                <a href={`#${c.id}`} className="font-medium">
                  {i + 1}. {c.title}
                </a>
                <span className="block text-xs text-neutral-500">{c.summary}</span>
              </li>
            ))}
            <li className="text-sm">
              <a href="#versies" className="font-medium">
                {MANUAL.length + 1}. Versies
              </a>
              <span className="block text-xs text-neutral-500">Welke versie draait er en wat is er veranderd.</span>
            </li>
          </ol>
        </nav>
      )}

      {chapters.map((c) => (
        <section key={c.id} id={c.id} className="card mb-6 scroll-mt-4 print:break-inside-auto">
          <h2 className="mb-1">
            {MANUAL.findIndex((m) => m.id === c.id) + 1}. {c.title}
          </h2>
          <p className="mb-4 text-sm text-neutral-600">{c.summary}</p>
          <div className="space-y-5">
            {c.sections.map((s) => {
              const idx = MANUAL.find((m) => m.id === c.id)!.sections.indexOf(s);
              return (
                <div key={s.title} id={sectionAnchor(c.id, idx)} className="scroll-mt-4">
                  <h3 className="mb-1 text-base font-semibold">{s.title}</h3>
                  <RichText text={s.text} className="text-sm leading-relaxed" />
                  {s.links && s.links.length > 0 && (
                    <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm print:hidden">
                      {s.links.map((l) => (
                        <Link key={l.href} href={l.href}>
                          {l.label} →
                        </Link>
                      ))}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
          {!query && (
            <p className="mt-4 text-right text-xs print:hidden">
              <a href="#">↑ Naar boven</a>
            </p>
          )}
        </section>
      ))}

      {!query && (
        <section id="versies" className="card mb-6 scroll-mt-4">
          <h2 className="mb-1">{MANUAL.length + 1}. Versies</h2>
          <p className="mb-3 text-sm">
            Nu: <AppVersion withUpdate className="font-medium" />
          </p>
          <div className="mb-4 space-y-2 text-sm leading-relaxed">
            <p>
              Elke update die online komt krijgt automatisch het volgende nummer: 1.1, 1.2, 1.3, … Een grote nieuwe versie (bijvoorbeeld 2.0) wordt alleen
              gemaakt als QHSE daartoe besluit; daarna gaat de telling verder met 2.1, 2.2, …
            </p>
            <p>
              {released
                ? "Deze versie is vrijgegeven voor gebruik."
                : "De app is nog niet vrijgegeven: dit is een test- en inrichtingsversie. Dat staat ook naast het versienummer, totdat de app wordt vrijgegeven."}
            </p>
          </div>
          {versions.length ? (
            <table className="table" data-export-name="Versies">
              <thead>
                <tr>
                  <th style={{ width: "6rem" }}>Versie</th>
                  <th style={{ width: "8rem" }}>Datum</th>
                  <th>Wat is er veranderd</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.version + v.commit}>
                    <td className="font-medium">{v.version}</td>
                    <td className="whitespace-nowrap">{formatDate(new Date(v.date))}</td>
                    <td className="text-sm">{v.message ?? <span className="text-neutral-500">Kleine aanpassingen</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-sm text-neutral-500">Er zijn nog geen versies vastgelegd. Dat gebeurt bij elke update die online komt.</p>
          )}
        </section>
      )}
    </>
  );
}
