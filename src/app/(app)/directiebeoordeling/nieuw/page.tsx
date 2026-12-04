import { requirePagePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { Field } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { getChoices } from "@/lib/choices";
import { createReview, registerReview } from "../actions";
import { ReviewNav } from "../review-nav";

export const metadata = { title: "Nieuwe directiebeoordeling" };

export default async function NewReviewPage() {
  await requirePagePermission("review.edit");
  const reviews = await prisma.managementReview.findMany({
    orderBy: [{ year: "desc" }, { createdAt: "desc" }],
    select: { id: true, title: true, year: true, _count: { select: { slides: true } } },
  });
  const kinds = await getChoices("reviewDocumentKind");
  const latest = reviews[0];
  // Als basis voor een nieuwe beoordeling alleen beoordelingen met dia's in het IMS.
  const withSlides = reviews.filter((r) => r._count.slides > 0);
  const nextYear = latest ? latest.year + 1 : new Date().getFullYear() - 1;

  return (
    <>
      <PageHeader
        title="Directiebeoordeling"
        description="Leg een directiebeoordeling vast die in SharePoint staat (bijvoorbeeld van eerdere jaren), of bouw een nieuwe op in het IMS in de opmaak van het eigen PowerPoint-template."
        breadcrumb={[{ href: "/directiebeoordeling", label: "Directiebeoordeling" }]}
        print={false}
      />
      <ReviewNav active="nieuw" canEdit />
      <section className="card mb-6 max-w-3xl print:hidden">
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
            <select name="kind" className="input" defaultValue={kinds[0] ?? ""}>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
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

      <section className="card mb-6 max-w-3xl print:hidden">
        <h2 className="mb-1">Nieuwe directiebeoordeling in het IMS</h2>
        <p className="mb-3 text-sm text-neutral-600">
          Kies een eerdere review als basis: alle dia&apos;s worden gekopieerd en je werkt ze bij (cijfers uit het IMS met één klik). Zonder basis krijg je een
          standaardopbouw.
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
    </>
  );
}
