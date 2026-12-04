import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { runSearch, SEARCH_KINDS } from "@/lib/search-data";
import { highlightParts, MIN_QUERY, searchTerms, type SearchKind } from "@/lib/search";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/ui";

export const metadata = { title: "Zoeken" };

function Marked({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {highlightParts(text, terms).map((p, i) =>
        p.hit ? (
          <mark key={i} className="rounded-sm bg-amber-100 text-inherit">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string; soort?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 200);
  const only = SEARCH_KINDS.some((k) => k.kind === sp.soort) ? (sp.soort as SearchKind) : undefined;
  const terms = searchTerms(q);
  const tooShort = q.trim().length > 0 && q.trim().length < MIN_QUERY;
  const groups = terms.length && !tooShort ? await runSearch(user, q, only) : [];
  // Bij een gekozen soort ook de aantallen van de andere soorten voor de knoppen.
  const all = only && terms.length && !tooShort ? await runSearch(user, q) : groups;
  const total = groups.reduce((n, g) => n + g.hits.length, 0);
  const qs = (soort?: string) => `/zoeken?${new URLSearchParams({ q, ...(soort ? { soort } : {}) }).toString()}`;

  return (
    <>
      <PageHeader
        title="Zoeken"
        print={false}
        description="Zoek in één keer door acties, risico's en kansen, wet- en regelgeving, meldingen, audits en bevindingen, milieuaspecten, doelstellingen, documenten, normeisen, bewijsbronnen, processen en leveranciers."
      />
      <form action="/zoeken" role="search" className="mb-4 flex flex-wrap items-center gap-2">
        <label htmlFor="zoekvraag" className="sr-only">
          Zoekvraag
        </label>
        <input
          id="zoekvraag"
          type="search"
          name="q"
          defaultValue={q}
          autoFocus={!q}
          className="input w-full max-w-xl"
          placeholder='Bijv. asbest, "werken op hoogte", #12, R-003, W-001, AU-002/1'
        />
        {only && <input type="hidden" name="soort" value={only} />}
        <button className="btn">Zoeken</button>
      </form>

      {!q.trim() ? (
        <div className="card max-w-2xl text-sm text-neutral-700">
          <p className="mb-2">Typ een of meer woorden. Elk woord moet voorkomen; met aanhalingstekens zoek je op een zinsdeel.</p>
          <p className="mb-2">
            Ook op nummer: <code>#12</code> (actie), <code>R-003</code> / <code>K-002</code> (risico/kans), <code>W-001</code> (wettelijke eis),{" "}
            <code>M-004</code> (melding), <code>AU-002</code> (audit), <code>AU-002/1</code> (bevinding), <code>MA-010</code> (milieuaspect), <code>D-002</code>{" "}
            (doelstelling), of het eigen nummer uit het register (bijv. R01, W001).
          </p>
          <p className="text-neutral-500">
            Sneltoets: druk op <kbd className="rounded border border-neutral-300 px-1">/</kbd> om het zoekvak in het menu te gebruiken.
          </p>
        </div>
      ) : tooShort ? (
        <EmptyState>Typ minstens {MIN_QUERY} tekens.</EmptyState>
      ) : (
        <>
          {all.length > 1 && (
            <nav className="tabs mb-4 flex flex-wrap gap-1" aria-label="Soort resultaat">
              <Link href={qs()} className={`badge no-underline ${!only ? "bg-brand-red text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}>
                Alles
              </Link>
              {all.map((g) => (
                <Link
                  key={g.kind}
                  href={qs(g.kind)}
                  className={`badge no-underline ${only === g.kind ? "bg-brand-red text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"}`}
                >
                  {g.label} <span className="ml-1 tabular-nums opacity-75">{g.more ? `${g.hits.length}+` : g.hits.length}</span>
                </Link>
              ))}
            </nav>
          )}
          {groups.length === 0 ? (
            <EmptyState>Niets gevonden voor “{q}”. Probeer minder of andere woorden.</EmptyState>
          ) : (
            <p className="mb-3 text-sm text-neutral-500">
              {total}
              {groups.some((g) => g.more) ? "+" : ""} resultaten
            </p>
          )}
          <div className="grid gap-4">
            {groups.map((g) => (
              <section key={g.kind} className="card p-0" aria-labelledby={`zoek-${g.kind}`}>
                <h2 id={`zoek-${g.kind}`} className="flex items-baseline justify-between border-b border-neutral-200 px-4 py-2 text-base font-semibold">
                  <span>
                    {g.label} <span className="text-sm font-normal text-neutral-500 tabular-nums">({g.more ? `${g.hits.length}+` : g.hits.length})</span>
                  </span>
                  {g.more && !only && (
                    <Link href={qs(g.kind)} className="text-sm font-normal">
                      Meer tonen
                    </Link>
                  )}
                </h2>
                <ul className="divide-y divide-neutral-100">
                  {g.hits.map((h) => (
                    <li key={h.id} className="px-4 py-2">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        {h.code && (
                          <span className="font-mono text-xs text-neutral-500">
                            <Marked text={h.code} terms={terms} />
                          </span>
                        )}
                        <Link href={h.href} className="font-medium">
                          <Marked text={h.title} terms={terms} />
                        </Link>
                        {h.meta && <span className="text-xs text-neutral-500">{h.meta}</span>}
                      </div>
                      {h.snippet && (
                        <p className="mt-0.5 text-sm text-neutral-600">
                          <Marked text={h.snippet} terms={terms} />
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}
