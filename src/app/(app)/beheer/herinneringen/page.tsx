import Link from "next/link";
import { requirePagePermission } from "@/lib/auth";
import { localMode } from "@/lib/env";
import { mailConfigured } from "@/lib/mail";
import { getLastRun, getReminderSettings, loadEveryonesWork } from "@/lib/reminders";
import { isRealAddress, mayReceive, reminderCounts } from "@/lib/reminder-mail";
import { MAIL_DAYS } from "@/lib/my-work";
import { ROLE_LABEL } from "@/lib/labels";
import { PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui";
import { MessageButton } from "@/components/message-button";
import { BeheerNav } from "../beheer-nav";
import { sendMyTestReminder } from "../../mijn-werk/actions";
import { sendRemindersNow, setQhseOverview, setRemindersEnabled, setUserWeeklyMail } from "./actions";

export const metadata = { title: "Herinneringsmail" };

const ON = "bg-green-50 text-green-800 ring-1 ring-green-200";
const OFF = "bg-neutral-100 text-neutral-700";

export default async function RemindersPage() {
  const user = await requirePagePermission("reminders.manage");
  const today = new Date();
  const [settings, lastRun, { people, work }] = await Promise.all([getReminderSettings(), getLastRun(), loadEveryonesWork(today)]);
  const smtp = mailConfigured();
  const cron = !localMode && !!process.env.CRON_SECRET;
  const rows = people.map((p) => {
    const c = reminderCounts(work.get(p.id) ?? [], today);
    const reason = !p.weeklyMail
      ? "Mail staat uit"
      : !isRealAddress(p.email)
        ? "Geen echt e-mailadres"
        : c.overdue + c.soon + c.flagged === 0 && !(p.role === "QHSE" && settings.qhseOverview)
          ? "Niets open"
          : null;
    return { p, c, gets: settings.enabled && mayReceive(p) && !reason, reason };
  });
  const receiving = rows.filter((r) => r.gets).length;

  return (
    <>
      <PageHeader
        title="Herinneringsmail"
        description={`Elke maandagochtend krijgt iedereen een mail met wat er voor hem of haar te laat is of binnen ${MAIL_DAYS} dagen verloopt (uit Mijn werk). Alleen als er iets openstaat. Hier zet je de mail aan of uit, voor iedereen of per persoon.`}
        breadcrumb={[{ href: "/beheer", label: "Stamgegevens" }]}
      />
      <BeheerNav active="/beheer/herinneringen" />

      <section className="card mb-6">
        <h2 className="mb-3">Instellingen</h2>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[14rem_1fr]">
          <dt className="font-medium">Herinneringsmail voor iedereen</dt>
          <dd className="flex flex-wrap items-center gap-3">
            <Badge className={settings.enabled ? ON : OFF}>{settings.enabled ? "Aan" : "Uit"}</Badge>
            <MessageButton
              action={setRemindersEnabled.bind(null, !settings.enabled)}
              label={settings.enabled ? "Uitzetten voor iedereen" : "Aanzetten voor iedereen"}
              primary={!settings.enabled}
              confirm={settings.enabled ? "De herinneringsmail voor iedereen uitzetten?" : undefined}
            />
          </dd>
          <dt className="font-medium">Overzicht per persoon voor QHSE</dt>
          <dd className="flex flex-wrap items-center gap-3">
            <Badge className={settings.qhseOverview ? ON : OFF}>{settings.qhseOverview ? "Aan" : "Uit"}</Badge>
            <MessageButton action={setQhseOverview.bind(null, !settings.qhseOverview)} label={settings.qhseOverview ? "Uitzetten" : "Aanzetten"} />
            <span className="text-neutral-500">QHSE ziet onderaan de mail per persoon hoeveel er te laat en binnenkort is.</span>
          </dd>
          <dt className="font-medium">Mailserver</dt>
          <dd>
            {smtp ? (
              <Badge className={ON}>Ingesteld</Badge>
            ) : (
              <>
                <Badge className="bg-red-50 text-brand-red-dark ring-1 ring-brand-red/30">Niet ingesteld</Badge>{" "}
                <span className="text-neutral-600">Zonder mailserver (SMTP_HOST, SMTP_USER, SMTP_PASSWORD, MAIL_FROM) wordt niets verstuurd.</span>
              </>
            )}
          </dd>
          <dt className="font-medium">Automatisch versturen</dt>
          <dd className="text-neutral-700">
            {localMode
              ? "In de lokale modus wordt niet automatisch verstuurd. Gebruik “Nu versturen”."
              : cron
                ? "Elke maandagochtend vroeg (Vercel Cron), hooguit één keer per week."
                : "Nog niet: zet het geheim CRON_SECRET in de instellingen van Vercel (Environment Variables), dan verstuurt Vercel de mail elke maandagochtend."}
          </dd>
          <dt className="font-medium">Laatst verstuurd</dt>
          <dd className="text-neutral-700">
            {lastRun
              ? `${new Date(lastRun.at).toLocaleString("nl-NL", { timeZone: "Europe/Amsterdam", dateStyle: "short", timeStyle: "short" })} (${lastRun.trigger === "cron" ? "automatisch" : `door ${lastRun.by}`}): ${lastRun.sent} verstuurd, ${lastRun.skipped} overgeslagen${lastRun.failed ? `, ${lastRun.failed} mislukt` : ""}`
              : "Nog nooit"}
          </dd>
        </dl>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-neutral-100 pt-4">
          <MessageButton
            action={sendRemindersNow}
            label="Nu versturen aan iedereen"
            disabled={!settings.enabled || !smtp}
            title={!settings.enabled ? "Zet de mail eerst aan" : !smtp ? "Geen mailserver ingesteld" : undefined}
            confirm={`De herinneringsmail nu versturen aan ${receiving} ${receiving === 1 ? "persoon" : "personen"}?`}
          />
          <MessageButton action={sendMyTestReminder} label="Testmail naar mij" disabled={!smtp || !isRealAddress(user.email)} />
          <Link href="/mijn-werk/mail" className="text-sm">
            Voorbeeld van mijn mail
          </Link>
        </div>
      </section>

      <section className="card" data-export-name="Ontvangers">
        <h2 className="mb-1">Per persoon</h2>
        <p className="mb-3 text-sm text-neutral-600">
          {settings.enabled
            ? `${receiving} van de ${rows.length} personen krijgen komende maandag een mail.`
            : "De mail staat uit voor iedereen; niemand krijgt een mail."}{" "}
          Iedereen kan de mail ook zelf uitzetten op Mijn werk. Auditors (alleen lezen) krijgen geen mail.
        </p>
        <table className="table">
          <thead>
            <tr>
              <th>Persoon</th>
              <th>Rol</th>
              <th>E-mail</th>
              <th>Mail</th>
              <th className="text-right">Te laat</th>
              <th className="text-right">Binnenkort</th>
              <th>Komende maandag</th>
              <th className="print:hidden"></th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, c, gets, reason }) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/mijn-werk?persoon=${p.id}`}>{p.name}</Link>
                </td>
                <td className="text-sm">{ROLE_LABEL[p.role]}</td>
                <td className="text-sm">{p.email}</td>
                <td className="whitespace-nowrap">
                  <Badge className={p.weeklyMail ? ON : OFF}>{p.weeklyMail ? "Aan" : "Uit"}</Badge>{" "}
                  <span className="print:hidden">
                    <MessageButton action={setUserWeeklyMail.bind(null, p.id, !p.weeklyMail)} label={p.weeklyMail ? "Uitzetten" : "Aanzetten"} />
                  </span>
                </td>
                <td className={`text-right tabular-nums ${c.overdue ? "font-semibold text-brand-red-dark" : ""}`}>{c.overdue}</td>
                <td className="text-right tabular-nums">{c.soon}</td>
                <td className="text-sm">{gets ? "✓ Krijgt mail" : <span className="text-neutral-500">{settings.enabled ? reason : "Mail staat uit"}</span>}</td>
                <td className="print:hidden">
                  <Link href={`/mijn-werk/mail?persoon=${p.id}`} className="text-sm whitespace-nowrap">
                    Voorbeeld
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
