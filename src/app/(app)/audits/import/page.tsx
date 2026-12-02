import { requirePagePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { AuditWorkbookImport } from "@/components/audit-workbook-import";

export const metadata = { title: "Audit inlezen" };

export default async function AuditImportPage() {
  await requirePagePermission("audits.edit");
  return (
    <>
      <PageHeader
        breadcrumb={[{ href: "/audits", label: "Audits" }]}
        title="Interne audit inlezen uit Excel"
        description="Voor het auditverslag interne audit CO2-prestatieladder (handboek 4.0, tabbladen Algemeen, Deel 1 en Deel 2). Het bestand wordt omgezet naar een gewone audit in de app: checklist per eis, bevindingen en acties."
        print={false}
      />
      <AuditWorkbookImport />
    </>
  );
}
