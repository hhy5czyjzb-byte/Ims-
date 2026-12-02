import { requirePagePermission } from "@/lib/auth";
import { PageHeader } from "@/components/page-header";
import { AuditProgramImport } from "@/components/audit-program-import";

export const metadata = { title: "Auditprogramma inlezen" };

export default async function AuditProgramImportPage() {
  await requirePagePermission("audits.edit");
  return (
    <>
      <PageHeader
        breadcrumb={[
          { href: "/audits", label: "Audits" },
          { href: "/audits/cyclus", label: "Auditprogramma" },
        ]}
        title="Auditprogramma inlezen uit Excel"
        description="Eenmalig je bestaande auditprogramma overnemen: onderdelen, frequenties, audits per kwartaal, onderbouwing en auditteam. Daarna beheer je het in de app."
        print={false}
      />
      <AuditProgramImport />
    </>
  );
}
