"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { UserError } from "@/lib/action-result";
import { appUrl } from "@/lib/password-links";
import { getReminderSettings, saveReminderSettings, sendReminders } from "@/lib/reminders";
import { messageAction, type MessageResult } from "@/lib/message-action";

const done = () => {
  revalidatePath("/beheer/herinneringen");
  revalidatePath("/mijn-werk");
};

/** Herinneringsmail voor iedereen aan of uit. */
export async function setRemindersEnabled(on: boolean): Promise<MessageResult> {
  return messageAction(async () => {
    const user = await requirePermission("reminders.manage");
    const s = await getReminderSettings();
    await saveReminderSettings({ ...s, enabled: on }, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ReminderSettings",
      summary: `Herinneringsmail voor iedereen ${on ? "aangezet" : "uitgezet"}`,
      details: { changes: [{ field: "enabled", label: "Herinneringsmail", from: s.enabled ? "aan" : "uit", to: on ? "aan" : "uit" }] },
    });
    done();
    return on ? "De herinneringsmail staat aan voor iedereen." : "De herinneringsmail staat uit voor iedereen.";
  });
}

/** Overzicht per persoon in de mail van QHSE aan of uit. */
export async function setQhseOverview(on: boolean): Promise<MessageResult> {
  return messageAction(async () => {
    const user = await requirePermission("reminders.manage");
    const s = await getReminderSettings();
    await saveReminderSettings({ ...s, qhseOverview: on }, user.id);
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "ReminderSettings",
      summary: `Overzicht per persoon in de mail van QHSE ${on ? "aangezet" : "uitgezet"}`,
      details: { changes: [{ field: "qhseOverview", label: "Overzicht QHSE", from: s.qhseOverview ? "aan" : "uit", to: on ? "aan" : "uit" }] },
    });
    done();
    return on ? "QHSE krijgt het overzicht per persoon." : "Geen overzicht per persoon meer.";
  });
}

/** Herinneringsmail voor één persoon aan of uit. */
export async function setUserWeeklyMail(userId: string, on: boolean): Promise<MessageResult> {
  return messageAction(async () => {
    const user = await requirePermission("reminders.manage");
    const target = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, weeklyMail: true } });
    if (!target) throw new UserError("Persoon niet gevonden.");
    await prisma.user.update({ where: { id: userId }, data: { weeklyMail: on } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "User",
      entityId: userId,
      summary: `Herinneringsmail van ${target.name} ${on ? "aangezet" : "uitgezet"}`,
      details: { changes: [{ field: "weeklyMail", label: "Herinneringsmail", from: target.weeklyMail ? "aan" : "uit", to: on ? "aan" : "uit" }] },
    });
    done();
    return on ? "Aan" : "Uit";
  });
}

/** Nu versturen aan iedereen (ook als deze week al verstuurd is). */
export async function sendRemindersNow(): Promise<MessageResult> {
  return messageAction(async () => {
    const user = await requirePermission("reminders.manage");
    let r;
    try {
      r = await sendReminders({ trigger: "manual", baseUrl: await appUrl(), by: user });
    } catch (e) {
      throw new UserError(e instanceof Error ? e.message : String(e));
    }
    if (r.disabled) throw new UserError("De herinneringsmail staat uit. Zet hem eerst aan.");
    done();
    return `${r.sent} verstuurd, ${r.skipped} overgeslagen (niets open, mail uit of geen echt adres)${r.failed ? `, ${r.failed} mislukt: ${r.errors.slice(0, 3).join("; ")}` : ""}.`;
  });
}
