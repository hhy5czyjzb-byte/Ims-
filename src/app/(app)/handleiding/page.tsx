import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDate } from "@/lib/format";
import { APP_VERSION_KEY, parseVersionState } from "@/lib/app-version";
import {
  buildManual,
  MANUAL_EDITS_KEY,
  MANUAL_TEXT_MAX,
  parseManualEdits,
  searchManual,
  sectionAnchor,
  type ManualChapterView,
  type ManualSectionView,
} from "@/lib/manual";
import { PageHeader } from "@/components/page-header";
import { RichText } from "@/components/rich-text";
import { RichTextarea } from "@/components/rich-textarea";
import { AppVersion } from "@/components/app-version";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { ActionButton } from "@/components/action-button";
import { Badge } from "@/components/ui";
import {
  addManualChapter,
  addManualSection,
  deleteManualChapter,
  hideManualSection,
  resetManualChapter,
  resetManualSection,
  saveManualChapter,
  saveManualSection,
} from "./actions";

export const metadata = { title: "Handleiding" };

type Search = { zoek?: string; wijzig?: string; nieuw?: string; hoofdstuk?: string };

const LINK_HINT = "Opmaak met de balk boven het vak. Een link naar een scherm in het IMS: kies Link en vul bijvoorbeeld /acties in.";

function SectionForm({ section, chapterId }: { section?: ManualSectionView; chapterId: string }) {
  const cancel = `/handleiding#${section ? sectionAnchor(section.key) : chapterId}`;
  return (
    <Form
      action={section ? saveManualSection.bind(null, section.key) : addManualSection.bind(null, chapterId)}
      className="mt-2 space-y-3 rounded-md border border-brand-red/30 bg-red-50/30 p-3 print:hidden"
    >
      <label className="block">
        <span className="label">Titel</span>
        <input name="title" defaultValue={section?.title ?? ""} required maxLength={200} className="input" />
      </label>
      <div>
        <span className="label">Tekst</span>
        <RichTextarea name="text" defaultValue={section?.text ?? ""} rows={8} required maxLength={MANUAL_TEXT_MAX} />
        <p className="mt-1 text-xs text-neutral-500">{LINK_HINT}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton>{section ? "Opslaan" : "Onderdeel toevoegen"}</SubmitButton>
        <Link href={cancel} className="btn-secondary">
          Annuleren
        </Link>
      </div>
    </Form>
  );
}

function ChapterForm({ chapter }: { chapter?: ManualChapterView }) {
  return (
    <Form
      action={chapter ? saveManualChapter.bind(null, chapter.id) : addManualChapter}
      className="mt-2 mb-4 space-y-3 rounded-md border border-brand-red/30 bg-red-50/30 p-3 print:hidden"
    >
      <label className="block">
        <span className="label">Titel van het hoofdstuk</span>
        <input name="title" defaultValue={chapter?.title ?? ""} required maxLength={200} className="input" />
      </label>
      <label className="block">
        <span className="label">Korte omschrijving (in de inhoudsopgave)</span>
        <input name="summary" defaultValue={chapter?.summary ?? ""} maxLength={500} className="input" />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <SubmitButton>{chapter ? "Opslaan" : "Hoofdstuk toevoegen"}</SubmitButton>
        <Link href={chapter ? `/handleiding#${chapter.id}` : "/handleiding"} className="btn-secondary">
          Annuleren
        </Link>
      </div>
    </Form>
  );
}

export default async function ManualPage({ searchParams }: { searchParams: Promise<Search> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const canEdit = can(user, "manual.edit");
  const query = (sp.zoek ?? "").trim().slice(0, 100);

  const [editsRow, versionRow] = await Promise.all([
    prisma.appSetting.findUnique({ where: { key: MANUAL_EDITS_KEY } }),
    prisma.appSetting.findUnique({ where: { key: APP_VERSION_KEY } }),
  ]);
  const all = buildManual(parseManualEdits(editsRow?.value), { includeHidden: canEdit });
  const visible = all.map((c) => ({ ...c, sections: c.sections.filter((s) => !s.hidden) }));
  const chapters = query ? searchManual(query, visible) : canEdit ? all : visible.filter((c) => c.sections.length);
  const number = new Map(all.map((c, i) => [c.id, i + 1]));
  const versions = parseVersionState(versionRow?.value)?.history ?? [];
  const released = process.env.NEXT_PUBLIC_APP_RELEASED === "true";
  const edit = canEdit ? sp : {};

  return (
    <>
      <PageHeader title="Handleiding" description="Uitleg over de werking van het IMS: wat elk onderdeel doet, wie wat mag en hoe je het gebruikt." />

      {canEdit && (
        <p className="mb-4 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700 print:hidden">
          Je kunt de handleiding aanpassen: <strong>✎ Bewerken</strong> bij een onderdeel of hoofdstuk, <strong>+ Onderdeel toevoegen</strong> onder een
          hoofdstuk en <strong>+ Hoofdstuk toevoegen</strong> onderaan. Een aangepast onderdeel kun je altijd terugzetten naar de standaardtekst.
        </p>
      )}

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
            {chapters.map((c) => (
              <li key={c.id} className="text-sm">
                <a href={`#${c.id}`} className="font-medium">
                  {number.get(c.id)}. {c.title}
                </a>
                {c.summary && <span className="block text-xs text-neutral-500">{c.summary}</span>}
              </li>
            ))}
            <li className="text-sm">
              <a href="#versies" className="font-medium">
                {all.length + 1}. Versies
              </a>
              <span className="block text-xs text-neutral-500">Welke versie draait er en wat is er veranderd.</span>
            </li>
          </ol>
        </nav>
      )}

      {chapters.map((c) => (
        <section key={c.id} id={c.id} className="card mb-6 scroll-mt-4 print:break-inside-auto">
          {edit.hoofdstuk === c.id ? (
            <ChapterForm chapter={c} />
          ) : (
            <div className="mb-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2>
                  {number.get(c.id)}. {c.title}
                  {canEdit && c.edited && <Badge className="ml-2 align-middle bg-amber-50 text-amber-800 ring-1 ring-amber-200">aangepast</Badge>}
                  {canEdit && c.custom && <Badge className="ml-2 align-middle bg-blue-50 text-blue-800">eigen hoofdstuk</Badge>}
                </h2>
                {canEdit && !query && (
                  <span className="flex flex-wrap items-center gap-2 text-sm print:hidden">
                    <Link href={`/handleiding?hoofdstuk=${c.id}#${c.id}`}>✎ Bewerken</Link>
                    {c.edited && <ActionButton action={resetManualChapter.bind(null, c.id)} label="Standaardtitel terugzetten" />}
                    {c.custom && (
                      <ActionButton
                        action={deleteManualChapter.bind(null, c.id)}
                        label="Hoofdstuk verwijderen"
                        confirm={`Hoofdstuk "${c.title}" met al zijn onderdelen verwijderen?`}
                      />
                    )}
                  </span>
                )}
              </div>
              {c.summary && <p className="text-sm text-neutral-600">{c.summary}</p>}
            </div>
          )}

          <div className="space-y-5">
            {c.sections.map((s) => (
              <div
                key={s.key}
                id={sectionAnchor(s.key)}
                className={`scroll-mt-4 ${s.hidden ? "rounded-md border border-dashed border-neutral-300 p-3 print:hidden" : ""}`}
              >
                {s.hidden ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-500">
                    <span>
                      Verborgen: <strong>{s.title}</strong> (lezers zien dit onderdeel niet)
                    </span>
                    <ActionButton action={hideManualSection.bind(null, s.key, false)} label="Weer tonen" />
                  </div>
                ) : edit.wijzig === s.key ? (
                  <SectionForm key={s.title + s.text} section={s} chapterId={c.id} />
                ) : (
                  <>
                    <h3 className="mb-1 text-base font-semibold">
                      {s.title}
                      {canEdit && s.edited && <Badge className="ml-2 align-middle bg-amber-50 text-amber-800 ring-1 ring-amber-200">aangepast</Badge>}
                      {canEdit && s.custom && <Badge className="ml-2 align-middle bg-blue-50 text-blue-800">toegevoegd</Badge>}
                    </h3>
                    <RichText text={s.text} className="text-sm leading-relaxed" />
                    {s.images?.map((im) => (
                      <figure key={im.src} className="mt-3 max-w-3xl break-inside-avoid">
                        <a href={im.src} target="_blank" rel="noopener noreferrer" title="Afbeelding groot openen">
                          {/* eslint-disable-next-line @next/next/no-img-element -- vaste screenshots uit public/handleiding */}
                          <img src={im.src} alt={im.alt} loading="lazy" className="w-full rounded-md border border-neutral-200 shadow-sm" />
                        </a>
                        <figcaption className="mt-1 text-xs text-neutral-600">{im.caption}</figcaption>
                      </figure>
                    ))}
                    {s.links && s.links.length > 0 && (
                      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm print:hidden">
                        {s.links.map((l) => (
                          <Link key={l.href} href={l.href}>
                            {l.label} →
                          </Link>
                        ))}
                      </p>
                    )}
                    {canEdit && (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm print:hidden">
                        <Link href={`/handleiding?wijzig=${encodeURIComponent(s.key)}#${sectionAnchor(s.key)}`}>✎ Bewerken</Link>
                        {s.edited && (
                          <ActionButton
                            action={resetManualSection.bind(null, s.key)}
                            label="Standaardtekst terugzetten"
                            confirm="De eigen tekst van dit onderdeel weghalen en de standaardtekst terugzetten?"
                          />
                        )}
                        {s.custom ? (
                          <ActionButton
                            action={hideManualSection.bind(null, s.key, true)}
                            label="Verwijderen"
                            confirm={`Onderdeel "${s.title}" verwijderen?`}
                          />
                        ) : (
                          <ActionButton action={hideManualSection.bind(null, s.key, true)} label="Verbergen" />
                        )}
                      </p>
                    )}
                  </>
                )}
              </div>
            ))}
            {c.custom && !c.sections.length && <p className="text-sm text-neutral-500">Nog geen onderdelen in dit hoofdstuk.</p>}
          </div>

          {canEdit &&
            !query &&
            (edit.nieuw === c.id ? (
              <div id={`${c.id}-nieuw`} className="mt-5 scroll-mt-4">
                <h3 className="text-base font-semibold">Nieuw onderdeel</h3>
                <SectionForm chapterId={c.id} />
              </div>
            ) : (
              <p className="mt-4 text-sm print:hidden">
                <Link href={`/handleiding?nieuw=${c.id}#${c.id}-nieuw`}>+ Onderdeel toevoegen</Link>
              </p>
            ))}
          {!query && (
            <p className="mt-4 text-right text-xs print:hidden">
              <a href="#">↑ Naar boven</a>
            </p>
          )}
        </section>
      ))}

      {canEdit &&
        !query &&
        (edit.hoofdstuk === "nieuw" ? (
          <section id="nieuw-hoofdstuk" className="card mb-6 scroll-mt-4 print:hidden">
            <h2 className="mb-1">Nieuw hoofdstuk</h2>
            <ChapterForm />
          </section>
        ) : (
          <p className="mb-6 print:hidden">
            <Link href="/handleiding?hoofdstuk=nieuw#nieuw-hoofdstuk" className="btn-secondary">
              + Hoofdstuk toevoegen
            </Link>
          </p>
        ))}

      {!query && (
        <section id="versies" className="card mb-6 scroll-mt-4">
          <h2 className="mb-1">{all.length + 1}. Versies</h2>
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
