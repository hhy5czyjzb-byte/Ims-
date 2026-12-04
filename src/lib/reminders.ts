import type { Role } from "@prisma/client";
import { prisma } from "./db";
import { logAudit } from "./audit";
import { mailConfigured, sendMail } from "./mail";
import { loadMyWork } from "./my-work-data";
import type { WorkItem } from "./my-work";
import {
  buildReminderMail,
  isoWeek,
  mayReceive,
  parseLastRun,
  parseReminderSettings,
  reminderCounts,
  REMINDER_LAST_RUN_KEY,
  REMINDER_SETTINGS_KEY,
  type LastRun,
  type OverviewRow,
  type ReminderSettings,
} from "./reminder-mail";

/** Versturen van de wekelijkse herinneringsmail (zie `reminder-mail.ts` voor de inhoud). */

export async function getReminderSettings(): Promise<ReminderSettings> {
  const row = await prisma.appSetting.findUnique({ where: { key: REMINDER_SETTINGS_KEY } });
  return parseReminderSettings(row?.value);
}

export async function saveReminderSettings(settings: ReminderSettings, userId: string | null): Promise<void> {
  const value = JSON.stringify(settings);
  await prisma.appSetting.upsert({
    where: { key: REMINDER_SETTINGS_KEY },
    create: { key: REMINDER_SETTINGS_KEY, value, updatedById: userId },
    update: { value, updatedById: userId },
  });
}

export async function getLastRun(): Promise<LastRun | null> {
  const row = await prisma.appSetting.findUnique({ where: { key: REMINDER_LAST_RUN_KEY } });
  return parseLastRun(row?.value);
}

const PEOPLE_SELECT = { id: true, name: true, email: true, role: true, customRoleId: true, active: true, weeklyMail: true } as const;

/** Werk van alle actieve gebruikers (behalve auditors), een paar tegelijk om de database niet te overbelasten. */
export async function loadEveryonesWork(today: Date) {
  const people = await prisma.user.findMany({ where: { active: true, role: { not: "AUDITOR" } }, orderBy: { name: "asc" }, select: PEOPLE_SELECT });
  const work = new Map<string, WorkItem[]>();
  for (let i = 0; i < people.length; i += 5) {
    const batch = people.slice(i, i + 5);
    const lists = await Promise.all(batch.map((p) => loadMyWork(p, today)));
    batch.forEach((p, j) => work.set(p.id, lists[j]));
  }
  return { people, work };
}

export function overviewRows(people: { id: string; name: string }[], work: Map<string, WorkItem[]>, today: Date): OverviewRow[] {
  return people
    .map((p) => ({ name: p.name, ...reminderCounts(work.get(p.id) ?? [], today) }))
    .filter((r) => r.overdue || r.soon)
    .sort((a, b) => b.overdue - a.overdue || b.soon - a.soon || a.name.localeCompare(b.name, "nl"))
    .map(({ name, overdue, soon }) => ({ name, overdue, soon }));
}

/** De mail van één persoon (voorbeeld, testmail). QHSE krijgt het overzicht per persoon als dat aanstaat. */
export async function reminderFor(person: { id: string; name: string; role: Role; customRoleId?: string | null }, baseUrl: string, today = new Date()) {
  const settings = await getReminderSettings();
  const items = await loadMyWork(person, today);
  let overview: OverviewRow[] | undefined;
  if (person.role === "QHSE" && settings.qhseOverview) {
    const all = await loadEveryonesWork(today);
    overview = overviewRows(all.people, all.work, today);
  }
  return buildReminderMail({ name: person.name, items, today, baseUrl, overview });
}

export type SendResult = { sent: number; failed: number; skipped: number; errors: string[]; alreadySent?: boolean; disabled?: boolean };

/**
 * Verstuur de herinneringsmail aan iedereen die in aanmerking komt en voor wie iets openstaat.
 * - `cron`: alleen als de mail aanstaat en deze week nog niet verstuurd is (een herhaalde aanroep stuurt niets dubbel).
 * - `manual`: QHSE drukt op "Nu versturen"; ook als deze week al verstuurd is, maar niet als de mail uitstaat.
 */
export async function sendReminders(opts: {
  trigger: "cron" | "manual";
  baseUrl: string;
  by?: { id: string; email: string; name: string } | null;
}): Promise<SendResult> {
  const settings = await getReminderSettings();
  if (!settings.enabled) return { sent: 0, failed: 0, skipped: 0, errors: [], disabled: true };
  if (!mailConfigured()) throw new Error("E-mail is niet ingesteld (SMTP_HOST en MAIL_FROM).");
  const today = new Date();
  const week = isoWeek(today);
  if (opts.trigger === "cron" && (await getLastRun())?.week === week) return { sent: 0, failed: 0, skipped: 0, errors: [], alreadySent: true };

  const { people, work } = await loadEveryonesWork(today);
  const overview = settings.qhseOverview ? overviewRows(people, work, today) : [];
  const result: SendResult = { sent: 0, failed: 0, skipped: 0, errors: [] };

  for (const p of people) {
    const items = work.get(p.id) ?? [];
    const isQhse = p.role === "QHSE" && settings.qhseOverview;
    const mail = buildReminderMail({ name: p.name, items, today, baseUrl: opts.baseUrl, overview: isQhse ? overview : undefined });
    if (!mayReceive(p) || (mail.count === 0 && !(isQhse && overview.length))) {
      result.skipped++;
      continue;
    }
    try {
      await sendMail({ to: p.email, subject: mail.subject, text: mail.text, html: mail.html });
      result.sent++;
      await logAudit({
        user: opts.by ?? null,
        action: "CREATE",
        entityType: "Reminder",
        entityId: p.id,
        summary: `Herinneringsmail verstuurd aan ${p.name} (${mail.count} punten)`,
      });
    } catch (e) {
      result.failed++;
      result.errors.push(`${p.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  const run: LastRun = {
    at: today.toISOString(),
    week,
    by: opts.by?.name ?? "automatisch",
    trigger: opts.trigger,
    sent: result.sent,
    failed: result.failed,
    skipped: result.skipped,
  };
  await prisma.appSetting.upsert({
    where: { key: REMINDER_LAST_RUN_KEY },
    create: { key: REMINDER_LAST_RUN_KEY, value: JSON.stringify(run), updatedById: opts.by?.id ?? null },
    update: { value: JSON.stringify(run), updatedById: opts.by?.id ?? null },
  });
  await logAudit({
    user: opts.by ?? null,
    action: "SYNC",
    entityType: "Reminder",
    summary: `Herinneringsmail ${opts.trigger === "cron" ? "automatisch" : "handmatig"} verstuurd: ${result.sent} verstuurd, ${result.failed} mislukt, ${result.skipped} overgeslagen`,
    details: result.errors.length ? { errors: result.errors.slice(0, 20) } : undefined,
  });
  return result;
}
