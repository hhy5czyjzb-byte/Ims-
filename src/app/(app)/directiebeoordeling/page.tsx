import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDate } from "@/lib/format";
import { Badge, EmptyState } from "@/components/ui";
import { PageHeader } from "@/components/page-header";
import { reviewDocumentComparator } from "@/lib/review-documents";
import { getChoices } from "@/lib/choices";
import { ReviewNav } from "./review-nav";
import { deleteReview } from "./actions";
import { ActionButton } from "@/components/action-button";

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

  return (
    <>
      <PageHeader
        title="Directiebeoordeling"
        description="Overzicht van alle directiebeoordelingen (managementreviews) per jaar, met de bestanden in SharePoint (presentatie, notulen, verslag, bijlagen). Een beoordeling kun je ook in het IMS opbouwen in de opmaak van het eigen PowerPoint-template, met cijfers uit het IMS."
        actions={
          canEdit ? (
            <Link href="/directiebeoordeling/nieuw" className="btn">
              + Nieuwe directiebeoordeling
            </Link>
          ) : undefined
        }
      />
      <ReviewNav active="overzicht" canEdit={canEdit} />

      {reviews.length === 0 ? (
        <EmptyState>
          Nog geen directiebeoordeling. Onder het tabblad <Link href="/directiebeoordeling/nieuw">Nieuwe directiebeoordeling</Link> leg je eerdere beoordelingen
          vast met hun bestanden in SharePoint, of maak je een nieuwe in het IMS (eventueel op basis van je bestaande PowerPoint).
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
                      <>
                        <Badge className="bg-amber-100 text-amber-900">Concept</Badge>
                        {canEdit && (
                          <span className="mt-1 block print:hidden">
                            <ActionButton
                              action={deleteReview.bind(null, r.id)}
                              label="Verwijderen"
                              confirm={`Concept "${r.title}" verwijderen?${r._count.slides ? ` Ook de ${r._count.slides} dia's worden verwijderd.` : ""} De bestanden in SharePoint blijven bestaan.`}
                            />
                          </span>
                        )}
                      </>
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
    </>
  );
}
