import { z } from "zod";
import { dueBand, dueText, MAIL_DAYS, mailItems, WORK_KIND_LABEL, type WorkItem } from "./my-work";

/**
 * Wekelijkse herinneringsmail (puur deel): instellingen, wie krijgt hem, en de mail zelf (tekst + HTML in de huisstijl).
 * Versturen staat in `reminders.ts`.
 */

export const REMINDER_SETTINGS_KEY = "reminders.settings";
export const REMINDER_LAST_RUN_KEY = "reminders.lastRun";

export const reminderSettingsSchema = z.object({
  /** Voor iedereen aan of uit (QHSE). Standaard uit, zodat er niets wordt verstuurd voordat QHSE het aanzet. */
  enabled: z.boolean().default(false),
  /** QHSE krijgt onderaan een overzicht per persoon (te laat / binnenkort). */
  qhseOverview: z.boolean().default(true),
});
export type ReminderSettings = z.infer<typeof reminderSettingsSchema>;

export function parseReminderSettings(raw: string | null | undefined): ReminderSettings {
  try {
    return reminderSettingsSchema.parse(raw ? JSON.parse(raw) : {});
  } catch {
    return reminderSettingsSchema.parse({});
  }
}

export type LastRun = { at: string; week: string; by: string; trigger: "cron" | "manual"; sent: number; failed: number; skipped: number };

export function parseLastRun(raw: string | null | undefined): LastRun | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.at === "string" && typeof v.week === "string" ? (v as LastRun) : null;
  } catch {
    return null;
  }
}

/** ISO-weeknummer als "2026-W49" (maandag = begin van de week); voorkomt dat de mail twee keer in een week gaat. */
export function isoWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

/** Adressen die geen echte mailbox zijn (lokale test- en voorbeeldgebruikers). */
export const isRealAddress = (email: string) =>
  /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && !/\.(local|test|invalid|localhost|example)$/i.test(email) && !/@example\.(com|org|net|nl)$/i.test(email);

export type Recipient = { id: string; name: string; email: string; role: string; active: boolean; weeklyMail: boolean };

/** Komt deze persoon in aanmerking (los van de inhoud)? Actief, eigen instelling aan, echt adres, geen auditor (alleen lezen). */
export function mayReceive(u: Recipient): boolean {
  return u.active && u.weeklyMail && u.role !== "AUDITOR" && isRealAddress(u.email);
}

export type OverviewRow = { name: string; overdue: number; soon: number };

/** Tellingen voor één persoon in de mail: te laat en binnen `MAIL_DAYS` dagen. */
export function reminderCounts(items: WorkItem[], today: Date): { overdue: number; soon: number; flagged: number } {
  const list = mailItems(items, today);
  const overdue = list.filter((i) => dueBand(i.due, today) === "overdue").length;
  const flagged = list.filter((i) => !i.due).length;
  return { overdue, soon: list.length - overdue - flagged, flagged };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (d: Date) => new Intl.DateTimeFormat("nl-NL", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Amsterdam" }).format(d);
const MAX_ROWS = 25;

export function buildReminderMail(p: { name: string; items: WorkItem[]; today: Date; baseUrl: string; overview?: OverviewRow[] }): {
  subject: string;
  text: string;
  html: string;
  count: number;
} {
  const base = p.baseUrl.replace(/\/+$/, "");
  const list = mailItems(p.items, p.today);
  const overdue = list.filter((i) => dueBand(i.due, p.today) === "overdue");
  const soon = list.filter((i) => i.due && dueBand(i.due, p.today) !== "overdue");
  const flagged = list.filter((i) => !i.due);
  const first = p.name.trim().split(/\s+/)[0] || "collega";
  const myWork = `${base}/mijn-werk`;

  const parts = [overdue.length && `${overdue.length} te laat`, soon.length && `${soon.length} binnenkort`, flagged.length && `${flagged.length} open`].filter(
    Boolean,
  ) as string[];
  const subject = `IMS – ${parts.length ? parts.join(", ") : "jouw overzicht van deze week"}`;

  const sections: { title: string; color: string; items: WorkItem[] }[] = [
    { title: "Te laat", color: "#c00d0d", items: overdue },
    { title: `Komende ${MAIL_DAYS} dagen`, color: "#b45309", items: soon },
    { title: "Open zonder datum", color: "#525252", items: flagged },
  ].filter((s) => s.items.length);

  const line = (i: WorkItem) => {
    const when = i.due ? `${fmt(i.due)} (${dueText(i.due, p.today)})` : (i.flag ?? "");
    return `- ${i.code} ${i.title} — ${i.todo}${when ? `, ${when}` : ""} [${WORK_KIND_LABEL[i.kind]}]`;
  };
  const textParts: string[] = [
    `Goedemorgen ${first},`,
    "",
    list.length ? "Dit staat er voor je open in het IMS:" : "Er staat deze week niets voor je open dat te laat is of binnenkort verloopt.",
    "",
  ];
  for (const s of sections) {
    textParts.push(`${s.title} (${s.items.length})`);
    for (const i of s.items.slice(0, MAX_ROWS)) textParts.push(line(i));
    if (s.items.length > MAX_ROWS) textParts.push(`… en nog ${s.items.length - MAX_ROWS}`);
    textParts.push("");
  }
  const ov = (p.overview ?? []).filter((r) => r.overdue || r.soon);
  if (ov.length) {
    textParts.push("Overzicht per persoon (QHSE)");
    for (const r of ov) textParts.push(`- ${r.name}: ${r.overdue} te laat, ${r.soon} binnenkort`);
    textParts.push("");
  }
  textParts.push(`Naar Mijn werk: ${myWork}`, "", footerText(myWork));

  const row = (i: WorkItem) => {
    const late = dueBand(i.due, p.today) === "overdue";
    const when = i.due
      ? `${esc(fmt(i.due))}<br><span style="font-size:12px;color:${late ? "#c00d0d" : "#666"}">${esc(dueText(i.due, p.today))}</span>`
      : `<span style="font-size:12px;color:#666">${esc(i.flag ?? "")}</span>`;
    return `<tr>
<td style="padding:6px 8px;border-bottom:1px solid #eee;font-family:Consolas,monospace;font-size:12px;color:#444;white-space:nowrap;vertical-align:top">${esc(i.code)}</td>
<td style="padding:6px 8px;border-bottom:1px solid #eee;vertical-align:top"><a href="${esc(base + i.href)}" style="color:#c00d0d;font-weight:bold;text-decoration:none">${esc(i.title)}</a><br><span style="font-size:12px;color:#666">${esc(WORK_KIND_LABEL[i.kind])} · ${esc(i.todo)}</span></td>
<td style="padding:6px 8px;border-bottom:1px solid #eee;white-space:nowrap;vertical-align:top;text-align:right">${when}</td>
</tr>`;
  };
  const sectionHtml = sections
    .map(
      (s) => `<h3 style="margin:20px 0 6px;font-size:15px;color:${s.color}">${esc(s.title)} (${s.items.length})</h3>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:14px">${s.items.slice(0, MAX_ROWS).map(row).join("")}</table>${
        s.items.length > MAX_ROWS ? `<p style="font-size:12px;color:#666">… en nog ${s.items.length - MAX_ROWS}; zie Mijn werk.</p>` : ""
      }`,
    )
    .join("");
  const overviewHtml = ov.length
    ? `<h3 style="margin:24px 0 6px;font-size:15px;color:#222">Overzicht per persoon (QHSE)</h3>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;font-size:13px">
<tr><th align="left" style="padding:6px 8px;background:#e30613;color:#fff">Persoon</th><th align="right" style="padding:6px 8px;background:#e30613;color:#fff">Te laat</th><th align="right" style="padding:6px 8px;background:#e30613;color:#fff">Binnenkort</th></tr>
${ov
  .map(
    (r) =>
      `<tr><td style="padding:5px 8px;border-bottom:1px solid #eee">${esc(r.name)}</td><td align="right" style="padding:5px 8px;border-bottom:1px solid #eee;${r.overdue ? "color:#c00d0d;font-weight:bold" : ""}">${r.overdue}</td><td align="right" style="padding:5px 8px;border-bottom:1px solid #eee">${r.soon}</td></tr>`,
  )
  .join("")}
</table>`
    : "";

  const html = `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#222">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="640" cellspacing="0" cellpadding="0" style="max-width:640px;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="background:#e30613;height:8px"></td></tr>
<tr><td style="padding:24px 28px 4px;font-size:18px;font-weight:bold;color:#c00d0d">Rouwmaat Groep · Integraal managementsysteem</td></tr>
<tr><td style="padding:8px 28px;font-size:14px;line-height:1.5">
<p>Goedemorgen ${esc(first)},</p>
<p>${list.length ? "Dit staat er voor je open in het IMS:" : "Er staat deze week niets voor je open dat te laat is of binnenkort verloopt."}</p>
${sectionHtml}
${overviewHtml}
<p style="margin:24px 0"><a href="${esc(myWork)}" style="background:#e30613;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;display:inline-block">Naar Mijn werk</a></p>
</td></tr>
<tr><td style="padding:12px 28px 24px;font-size:12px;color:#666">${esc(footerText(myWork))}</td></tr>
<tr><td style="background:#c00d0d;height:6px"></td></tr>
</table></td></tr></table></body></html>`;

  return { subject, text: textParts.join("\n"), html, count: list.length };
}

function footerText(myWork: string) {
  return `Je krijgt deze mail op maandag als er iets voor je openstaat. Liever geen mail meer? Zet hem uit op Mijn werk (${myWork}).`;
}
