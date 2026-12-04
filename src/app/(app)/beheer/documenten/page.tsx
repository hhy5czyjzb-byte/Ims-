import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { formatDateTime } from "@/lib/format";
import { getDocumentSettings } from "@/lib/document-settings";
import {
  DEFAULT_REVIEW_MONTHS,
  DOCUMENT_SETTINGS_KEY,
  MAX_REVIEW_MONTHS,
  MIN_REVIEW_MONTHS,
  nextRevision,
  revisionState,
  REVIEW_SOON_DAYS,
} from "@/lib/document-review";
import { PageHeader } from "@/components/page-header";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { Field } from "@/components/ui";
import { BeheerNav } from "../beheer-nav";
import { saveDocumentSettings } from "./actions";

export const metadata = { title: "Documenten" };

export default async function DocumentSettingsPage() {
  const user = await requireUser();
  const canEdit = can(user, "documents.edit");
  const today = new Date();
  const [settings, row, docs] = await Promise.all([
    getDocumentSettings(),
    prisma.appSetting.findUnique({ where: { key: DOCUMENT_SETTINGS_KEY }, include: { updatedBy: { select: { name: true } } } }),
    prisma.document.findMany({ where: { removedInSource: false }, select: { revisionDate: true } }),
  ]);
  const states = docs.map((d) => revisionState(nextRevision(d.revisionDate, settings.reviewMonths), today));
  const count = (s: string) => states.filter((x) => x === s).length;

  return (
    <>
      <PageHeader
        title="Documenten"
        description="Instellingen voor Documentbeheer: hoe vaak een document herzien moet worden."
        breadcrumb={[{ href: "/beheer", label: "Stamgegevens" }]}
      />
      <BeheerNav active="/beheer/documenten" />

      <section className="card mb-6 max-w-3xl">
        <h2 className="mb-2">Revisietermijn</h2>
        <p className="mb-3 text-sm text-neutral-700">
          De <strong>revisiedatum</strong> van een document is de datum waarop het voor het laatst is herzien. De <strong>volgende revisie</strong> is die datum
          plus de revisietermijn. Een document staat pas op <strong>verlopen</strong> als de volgende revisie voorbij is, en op <strong>binnenkort</strong> als
          die binnen {REVIEW_SOON_DAYS} dagen valt. Standaard is de termijn {DEFAULT_REVIEW_MONTHS} maanden (eens per jaar).
        </p>
        {canEdit ? (
          <Form action={saveDocumentSettings} className="flex flex-wrap items-end gap-3" key={row?.updatedAt.toISOString() ?? "standaard"}>
            <Field label="Revisietermijn (maanden)" hint={`${MIN_REVIEW_MONTHS} t/m ${MAX_REVIEW_MONTHS}; 12 = eens per jaar, 24 = eens per twee jaar`}>
              <input
                type="number"
                name="reviewMonths"
                min={MIN_REVIEW_MONTHS}
                max={MAX_REVIEW_MONTHS}
                step={1}
                required
                defaultValue={settings.reviewMonths}
                className="input w-32"
              />
            </Field>
            <SubmitButton>Opslaan</SubmitButton>
          </Form>
        ) : (
          <p className="text-sm">
            Revisietermijn: <strong>{settings.reviewMonths} maanden</strong>.
          </p>
        )}
        {row?.updatedBy && (
          <p className="mt-2 text-xs text-neutral-500">
            Laatst gewijzigd op {formatDateTime(row.updatedAt)} door {row.updatedBy.name}.
          </p>
        )}
      </section>

      <section className="card max-w-3xl text-sm">
        <h2 className="mb-2">Stand met deze termijn</h2>
        <ul className="grid gap-1">
          <li>
            <Link href="/documenten?filter=revisie">Verlopen: {count("overdue")}</Link>
          </li>
          <li>
            <Link href="/documenten?filter=revisie">
              Binnenkort (binnen {REVIEW_SOON_DAYS} dagen): {count("soon")}
            </Link>
          </li>
          <li>Actueel: {count("ok")}</li>
          <li>Zonder revisiedatum: {count("none")}</li>
        </ul>
      </section>
    </>
  );
}
