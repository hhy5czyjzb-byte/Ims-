import { requirePagePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { AuditDocImport } from "@/components/audit-doc-import";

export const metadata = { title: "Auditverslag inlezen" };

export default async function AuditDocImportPage() {
  await requirePagePermission("audits.edit");
  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/audits", label: "Audits" },
          { href: "/audits/checklists", label: "Checklists" },
        ]}
        title="Auditverslag inlezen uit Word"
        description="Bijvoorbeeld de interne audit BRL SVMS-007. De vragen worden een eigen checklist; desgewenst wordt de audit zelf ook ingelezen met de conclusies, bevindingen en acties."
        print={false}
      />
      <AuditDocImport />
    </>
  );
}
