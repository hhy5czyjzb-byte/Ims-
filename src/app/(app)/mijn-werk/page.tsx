import type { Role } from "@prisma/client";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { can } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { formatDate } from "@/lib/format";
import { loadMyWork } from "@/lib/my-work-data";
import { DUE_BAND_LABEL, dueBand, dueText, MAIL_DAYS, WORK_GROUPS, WORK_KIND_LABEL, workSummary, type DueBand, type WorkItem } from "@/lib/my-work";
import { PageHeader } from "@/components/page-header";
import { Badge, StatCard } from "@/components/ui";
import { Filters } from "@/components/mobile-filters";
import { MessageButton } from "@/components/message-button";
import { getReminderSettings } from "@/lib/reminders";
import { mailConfigured } from "@/lib/mail";
import { isRealAddress } from "@/lib/reminder-mail";
import { sendMyTestReminder, setMyWeeklyMail } from "./actions";

export const metadata = { title: "Mijn werk" };

const BAND_CLASS: Record<DueBand, string> = {
  overdue: "bg-red-50 text-brand-red-dark ring-1 ring-brand-red/30",
  week: "bg-amber-50 text-amber-800 ring-1 ring-amber-300",
  month: "bg-blue-50 text-blue-800",
  later: "bg-neutral-100 text-neutral-700",
  none: "bg-neutral-100 text-neutral-600",
};

function DueCell({ item, today }: { item: WorkItem; today: Date }) {
  if (!item.due) return <span className="text-neutral-400">—</span>;
  const band = dueBand(item.due, today);
  return (
    <span className="whitespace-nowrap">
      <span className={band === "overdue" ? "font-semibold text-brand-red-dark" : ""}>{formatDate(item.due)}</span>
      <span className={`ml-2 badge ${BAND_CLASS[band]}`}>{dueText(item.due, today)}</span>
    </span>
  );
}

function WorkTable({ items, today, showKind }: { items: WorkItem[]; today: Date; showKind?: boolean }) {
  return (
    <table className="table">
      <thead>
        <tr>
          <th style={{ width: "7rem" }}>Nr.</th>
          <th>Wat</th>
          {showKind && <th>Onderdeel</th>}
          <th>Te doen</th>
          <th>Datum</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {items.map((i) => (
          <tr key={`${i.kind}:${i.id}`}>
            <td className="font-mono text-xs whitespace-nowrap">{i.code}</td>
            <td>
              <Link href={i.href} className="font-medium">
                {i.title}
              </Link>
            </td>
            {showKind && <td className="text-sm text-neutral-600">{WORK_KIND_LABEL[i.kind]}</td>}
            <td className="text-sm">{i.todo}</td>
            <td>
              <DueCell item={i} today={today} />
            </td>
            <td className="text-sm">
              {i.detail && <span className="text-neutral-600">{i.detail}</span>}
              {i.flag && <Badge className={`ml-1 ${i.flag === "Open melding" ? BAND_CLASS.none : BAND_CLASS.week}`}>{i.flag}</Badge>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function MyWorkPage({ searchParams }: { searchParams: Promise<{ persoon?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const mayPick = can(user, "mywork.others");

  // QHSE en directie kunnen het werk van een ander bekijken (bijv. bij afwezigheid of in een overleg).
  let person: { id: string; name: string; role: Role; customRoleId: string | null } = {
    id: user.id,
    name: user.name ?? "",
    role: user.role,
    customRoleId: user.customRoleId,
  };
  if (mayPick && sp.persoon && sp.persoon !== user.id) {
    const other = await prisma.user.findUnique({ where: { id: sp.persoon }, select: { id: true, name: true, role: true, customRoleId: true } });
    if (other) {
      person = { id: other.id, name: other.name ?? "", role: other.role, customRoleId: other.customRoleId };
      await logAudit({ user, action: "VIEW", entityType: "MyWork", entityId: other.id, summary: `Mijn werk bekeken van ${other.name ?? other.id}` });
    }
  }
  const self = person.id === user.id;

  const today = new Date();
  const [items, people, reminder, me] = await Promise.all([
    loadMyWork(person, today),
    mayPick ? prisma.user.findMany({ where: { active: true }, orderBy: { name: "asc" }, select: { id: true, name: true, email: true } }) : Promise.resolve([]),
    getReminderSettings(),
    prisma.user.findUnique({ where: { id: person.id }, select: { weeklyMail: true, email: true, role: true } }),
  ]);
  const summary = workSummary(items, today);
  const first = items.filter((i) => ["overdue", "week"].includes(dueBand(i.due, today)));
  const groups = WORK_GROUPS.map((g) => ({ ...g, items: items.filter((i) => i.kind === g.kind) }));
  const filled = groups.filter((g) => g.items.length);
  const empty = groups.filter((g) => !g.items.length);

  return (
    <>
      <PageHeader
        title={self ? "Mijn werk" : `Werk van ${person.name}`}
        description={
          self
            ? "Alles wat bij jou ligt, uit alle onderdelen van het IMS: acties, toetsingen, audits, beoordelingen en meldingen. Wat te laat is staat bovenaan."
            : `Alles wat bij ${person.name} ligt, uit alle onderdelen van het IMS.`
        }
      />

      {mayPick && (
        <Filters>
          <form className="mb-4 flex flex-wrap items-end gap-2">
            <label className="block">
              <span className="label">Bekijken voor</span>
              <select name="persoon" defaultValue={person.id} className="input w-72">
                {people.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name || p.email}
                    {p.id === user.id ? " (ik)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <button className="btn-secondary">Tonen</button>
            {!self && (
              <Link href="/mijn-werk" className="btn-link">
                Terug naar mijn eigen werk
              </Link>
            )}
          </form>
        </Filters>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatCard label={DUE_BAND_LABEL.overdue} value={summary.overdue} tone={summary.overdue ? "alert" : "ok"} hint="Datum is verstreken" />
        <StatCard label={DUE_BAND_LABEL.week} value={summary.week} hint="Vandaag t/m over 7 dagen" />
        <StatCard label={DUE_BAND_LABEL.month} value={summary.month} hint="Binnen 31 dagen" />
        <StatCard label="Totaal" value={summary.total} hint={`${summary.flagged} met een aandachtspunt`} />
      </div>

      {items.length === 0 ? (
        <section className="card mb-6 text-center">
          <p className="text-lg font-semibold text-green-700">✓ Er ligt niets open{self ? " voor jou" : ""}.</p>
          <p className="mt-1 text-sm text-neutral-600">Geen open acties, toetsingen, audits, beoordelingen of meldingen.</p>
        </section>
      ) : (
        <>
          {first.length > 0 && (
            <section className="card mb-6 border-brand-red/30" data-export-name="Eerst doen">
              <h2 className="mb-1">Eerst doen</h2>
              <p className="mb-3 text-sm text-neutral-600">Te laat of deze week aan de beurt.</p>
              <WorkTable items={first} today={today} showKind />
            </section>
          )}

          {filled.map((g) => (
            <section key={g.kind} className="card mb-6" data-export-name={g.title}>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <h2>
                  {g.title} <span className="text-base font-normal text-neutral-500">({g.items.length})</span>
                </h2>
                {g.more && self && (
                  <Link href={g.more.href} className="text-sm print:hidden">
                    {g.more.label} →
                  </Link>
                )}
              </div>
              <WorkTable items={g.items} today={today} />
            </section>
          ))}
        </>
      )}

      {empty.length > 0 && items.length > 0 && (
        <p className="mb-6 text-sm text-neutral-500">Niets open bij: {empty.map((g) => g.title.toLowerCase()).join(", ")}.</p>
      )}

      {me && me.role !== "AUDITOR" && (
        <section id="herinnering" className="card mb-6 scroll-mt-4 print:hidden">
          <h2 className="mb-1">Herinneringsmail</h2>
          <p className="mb-3 text-sm text-neutral-600">
            Elke maandagochtend een mail met wat te laat is of binnen {MAIL_DAYS} dagen verloopt, alleen als er iets openstaat.
          </p>
          {!reminder.enabled && (
            <p className="mb-3 rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
              De herinneringsmail staat op dit moment <strong>uit voor iedereen</strong>.{" "}
              {can(user, "reminders.manage") ? (
                <Link href="/beheer/herinneringen">Aanzetten bij Stamgegevens → Herinneringsmail</Link>
              ) : (
                "QHSE kan hem aanzetten."
              )}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm">
              {self ? "Jij krijgt de mail:" : `${person.name} krijgt de mail:`}{" "}
              <Badge className={me.weeklyMail ? "bg-green-50 text-green-800 ring-1 ring-green-200" : "bg-neutral-100 text-neutral-700"}>
                {me.weeklyMail ? "Aan" : "Uit"}
              </Badge>
            </span>
            {self && <MessageButton action={setMyWeeklyMail.bind(null, !me.weeklyMail)} label={me.weeklyMail ? "Mail uitzetten" : "Mail aanzetten"} />}
            <Link href={self ? "/mijn-werk/mail" : `/mijn-werk/mail?persoon=${person.id}`} className="text-sm">
              Voorbeeld bekijken
            </Link>
            {self && mailConfigured() && isRealAddress(me.email) && <MessageButton action={sendMyTestReminder} label="Testmail naar mij" />}
          </div>
          {!isRealAddress(me.email) && (
            <p className="mt-2 text-xs text-neutral-500">Het e-mailadres {me.email} is geen echte mailbox; hier gaat geen mail naartoe.</p>
          )}
        </section>
      )}

      <p className="text-xs text-neutral-500 print:hidden">Toetsingen en herbeoordelingen staan hier vanaf 90 dagen voor de datum.</p>
    </>
  );
}
