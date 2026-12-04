import type { Role } from "@prisma/client";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { appUrl } from "@/lib/password-links";
import { reminderFor, getReminderSettings } from "@/lib/reminders";
import { PageHeader } from "@/components/page-header";
import { mayReceive } from "@/lib/reminder-mail";

export const metadata = { title: "Voorbeeld herinneringsmail" };

/** Voorbeeld van de herinneringsmail zoals hij nu zou worden verstuurd (eigen mail, of die van een ander voor QHSE/directie). */
export default async function ReminderPreviewPage({ searchParams }: { searchParams: Promise<{ persoon?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  let person: { id: string; name: string; role: Role; email: string; customRoleId: string | null } = {
    id: user.id,
    name: user.name,
    role: user.role,
    email: user.email,
    customRoleId: user.customRoleId,
  };
  if (sp.persoon && sp.persoon !== user.id) {
    if (!can(user, "mywork.others")) redirect("/geen-toegang");
    const other = await prisma.user.findUnique({ where: { id: sp.persoon }, select: { id: true, name: true, role: true, email: true, customRoleId: true } });
    if (other) person = other;
  }
  const [mail, settings, prefs] = await Promise.all([
    reminderFor(person, await appUrl()),
    getReminderSettings(),
    prisma.user.findUnique({ where: { id: person.id }, select: { weeklyMail: true, active: true } }),
  ]);
  const receivable = prefs ? mayReceive({ ...person, weeklyMail: prefs.weeklyMail, active: prefs.active }) : false;
  const back = person.id === user.id ? "/mijn-werk" : `/mijn-werk?persoon=${person.id}`;

  return (
    <>
      <PageHeader
        title="Voorbeeld herinneringsmail"
        description={`Zo ziet de mail voor ${person.name} er op dit moment uit. Er wordt niets verstuurd.`}
        breadcrumb={[{ href: back, label: "Mijn werk" }]}
        print={false}
      />
      <dl className="card mb-4 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-neutral-500">Aan</dt>
        <dd>{person.email}</dd>
        <dt className="text-neutral-500">Onderwerp</dt>
        <dd className="font-medium">{mail.subject}</dd>
        <dt className="text-neutral-500">Wordt verstuurd</dt>
        <dd>
          {!settings.enabled
            ? "Nee: de herinneringsmail staat uit voor iedereen."
            : !prefs?.weeklyMail
              ? "Nee: de mail staat uit voor deze persoon."
              : !receivable
                ? "Nee: geen echt e-mailadres (of auditor / niet actief)."
                : mail.count === 0 && !mail.html.includes("Overzicht per persoon")
                  ? "Nee: er staat niets open dat te laat is of binnenkort verloopt."
                  : "Ja, maandagochtend."}
        </dd>
      </dl>
      <iframe title="Voorbeeld van de mail" srcDoc={mail.html} sandbox="" className="h-[75vh] w-full rounded-lg border border-neutral-200 bg-white" />
    </>
  );
}
