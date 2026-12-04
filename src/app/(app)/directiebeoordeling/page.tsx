import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState, Field } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { reviewDocumentComparator } from "@/lib/review-documents";
import { getChoices } from "@/lib/choices";
import { createReview, registerReview } from "./actions";

export const metadata = { title: "Directiebeoordeling" };

export default async function ReviewsPage() {
  const user = await requireUser();
  const canEdit = can(user, "review.edit");
  const reviews = await prisma.managementReview.findMany({
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    include: {
      approvedBy: { select: { name: true } },
      documents: true,
      actions: { select: { status: true } },
      _count: { select: { slides: true } },
    },
  });
  const kinds = await getChoices("reviewDocumentKind");
  const compareDocs = reviewDocumentComparator(kinds);
  const latest = reviews[0];
  // Als basis voor een nieuwe beoordeling alleen beoordelingen met dia's in het IMS.
  const withSlides = reviews.filter((r) => r._count.slides > 0);
  const nextYear = latest ? latest.year + 1 : new Date().getFullYear() - 1;

  return (
    <>
      <PageHeader
        title="Directiebeoordeling"
        description="Overzicht van alle directiebeoordelingen (managementreviews) per jaar, met de bestanden in SharePoint (presentatie, notulen, verslag, bijlagen). Een beoordeling kun je ook in het IMS opbouwen in de opmaak van het eigen PowerPoint-template, met cijfers uit het IMS."
        actions={
          canEdit ? (
            <Link href="/directiebeoordeling/import" className="btn-secondary">
              PowerPoint-template inlezen
            </Link>
          ) : undefined
        }
      />

      {reviews.length === 0 ? (
        <EmptyState>
          Nog geen directiebeoordeling. Leg eerdere beoordelingen vast met hun bestanden in SharePoint, of maak een nieuwe in het IMS (eventueel op basis van je
          bestaande PowerPoint).
        </EmptyState>
      ) : (
        <table className="table" data-export-name="Directiebeoordelingen">
          <thead>
            <tr>
              <th>Jaar</th>
              <th>Directiebeoordeling</th>
              <th>Vergadering</th>
              <th>Status</th>
              <th>Bestanden in SharePoint</th>
              <th>In het IMS</th>
              <th>Acties</th>
            </tr>
          </thead>
          <tbody>
            {reviews.map((r) => {
              const open = r.actions.filter((a) => a.status === "OPEN" || a.status === "IN_PROGRESS").length;
              const docs = [...r.documents].sort(compareDocs);
              return (
                <tr key={r.id}>
                  <td className="font-semibold whitespace-nowrap">{r.year}</td>
                  <td>
                    <Link href={`/directiebeoordeling/${r.id}`}>{r.title}</Link>
                  </td>
                  <td className="whitespace-nowrap">{r.meetingDate ? formatDate(r.meetingDate) : "—"}</td>
                  <td>
                    {r.status === "APPROVED" ? (
                      <>
                        <Badge className="bg-green-100 text-green-800">Vastgesteld</Badge>
                        <span className="block text-xs text-neutral-500">
                          {formatDate(r.approvedAt)}
                          {r.approvedBy ? ` door ${r.approvedBy.name}` : ""}
                        </span>
                      </>
                    ) : (
                      <Badge className="bg-amber-100 text-amber-900">Concept</Badge>
                    )}
                  </td>
                  <td>
                    {docs.length === 0 ? (
                      <Link href={`/directiebeoordeling/${r.id}#bestanden`} className="text-xs text-neutral-500">
                        {canEdit ? "+ bestand toevoegen" : "—"}
                      </Link>
                    ) : (
                      <ul className="space-y-0.5">
                        {docs.map((d) => (
                          <li key={d.id}>
                            <span className="text-xs text-neutral-500">{d.kind}: </span>
                            <a href={d.url} target="_blank" rel="noopener noreferrer">
                              {d.title} ↗
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                  <td className="whitespace-nowrap">{r._count.slides ? `${r._count.slides} dia's` : "—"}</td>
                  <td className="whitespace-nowrap">
                    {r.actions.length ? (
                      <Link href={`/directiebeoordeling/${r.id}`}>
                        {open} open / {r.actions.length}
                      </Link>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {canEdit && (
        <section className="card mt-6 max-w-3xl print:hidden">
          <h2 className="mb-1">Directiebeoordeling vastleggen die in SharePoint staat</h2>
          <p className="mb-3 text-sm text-neutral-600">
            Voor beoordelingen die je niet in het IMS opbouwt, bijvoorbeeld van eerdere jaren. Vul de gegevens en (optioneel) het eerste bestand in; daarna voeg
            je op de pagina van de beoordeling de overige bestanden toe (notulen, verslag, bijlagen).
          </p>
          <Form action={registerReview} className="grid gap-3 sm:grid-cols-6">
            <Field label="Titel" className="sm:col-span-3">
              <input name="title" required className="input" defaultValue={`Managementreview ${nextYear}`} />
            </Field>
            <Field label="Beoordelingsjaar">
              <input name="year" type="number" min={2000} max={2100} required className="input" defaultValue={nextYear} />
            </Field>
            <Field label="Datum vergadering" className="sm:col-span-2">
              <input name="meetingDate" type="date" className="input" />
            </Field>
            <label className="flex items-center gap-2 text-sm sm:col-span-6">
              <input type="checkbox" name="approved" defaultChecked /> Is vastgesteld (op de datum van de vergadering)
            </label>
            <Field label="Soort bestand">
              <input name="kind" list="review-kinds" className="input" defaultValue={kinds[0] ?? ""} />
              <datalist id="review-kinds">
                {kinds.map((k) => (
                  <option key={k} value={k} />
                ))}
              </datalist>
            </Field>
            <Field label="Link naar het bestand in SharePoint" className="sm:col-span-3">
              <input name="url" type="url" className="input" placeholder="https://…sharepoint.com/…" />
            </Field>
            <Field label="Titel bestand (leeg = bestandsnaam)" className="sm:col-span-2">
              <input name="docTitle" className="input" />
            </Field>
            <div className="sm:col-span-6">
              <SubmitButton variant="secondary">Vastleggen</SubmitButton>
            </div>
          </Form>
        </section>
      )}

      {canEdit && (
        <section className="card mt-6 max-w-3xl print:hidden">
          <h2 className="mb-1">Nieuwe directiebeoordeling in het IMS</h2>
          <p className="mb-3 text-sm text-neutral-600">
            Kies een eerdere review als basis: alle dia&apos;s worden gekopieerd en je werkt ze bij (cijfers uit het IMS met één klik). Zonder basis krijg je
            een standaardopbouw.
          </p>
          <Form action={createReview} className="grid gap-3 sm:grid-cols-3">
            <Field label="Titel" className="sm:col-span-2">
              <input name="title" required className="input" defaultValue={`Managementreview ${nextYear}`} />
            </Field>
            <Field label="Beoordelingsjaar">
              <input name="year" type="number" min={2000} max={2100} required className="input" defaultValue={nextYear} />
            </Field>
            <Field label="Op basis van" className="sm:col-span-2">
              <select name="basedOnId" className="input" defaultValue={withSlides[0]?.id ?? ""}>
                <option value="">Standaardopbouw (leeg, met IMS-dia&apos;s)</option>
                {withSlides.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Datum vergadering">
              <input name="meetingDate" type="date" className="input" />
            </Field>
            <Field label="Voettekst op de dia's" className="sm:col-span-3">
              <input name="footerText" className="input" placeholder={`Managementreview ${nextYear}`} />
            </Field>
            <div>
              <SubmitButton>Aanmaken</SubmitButton>
            </div>
          </Form>
        </section>
      )}
    </>
  );
}
