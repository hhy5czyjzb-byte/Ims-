"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { UserError } from "@/lib/action-result";
import { mailConfigured, sendMail } from "@/lib/mail";
import { appUrl } from "@/lib/password-links";
import { reminderFor } from "@/lib/reminders";
import { isRealAddress } from "@/lib/reminder-mail";
import { messageAction, type MessageResult } from "@/lib/message-action";

/** Eigen herinneringsmail aan- of uitzetten (op Mijn werk). */
export async function setMyWeeklyMail(on: boolean): Promise<MessageResult> {
  return messageAction(async () => {
    const user = await requireUser();
    if (user.role === "AUDITOR") throw new UserError("Een auditor krijgt geen herinneringsmail.");
    await prisma.user.update({ where: { id: user.id }, data: { weeklyMail: on } });
    await logAudit({
      user,
      action: "UPDATE",
      entityType: "User",
      entityId: user.id,
      summary: `Herinneringsmail ${on ? "aangezet" : "uitgezet"} door ${user.name} zelf`,
      details: { changes: [{ field: "weeklyMail", label: "Herinneringsmail", from: on ? "uit" : "aan", to: on ? "aan" : "uit" }] },
    });
    revalidatePath("/mijn-werk");
    revalidatePath("/beheer/herinneringen");
    return on ? "De herinneringsmail staat aan." : "De herinneringsmail staat uit.";
  });
}

/** Stuur de herinneringsmail van nu naar jezelf (om te zien hoe hij eruitziet). */
export async function sendMyTestReminder(): Promise<MessageResult> {
  return messageAction(async () => {
    const user = await requireUser();
    if (!mailConfigured()) throw new UserError("Er is geen mailserver ingesteld (SMTP_HOST en MAIL_FROM). Bekijk het voorbeeld in de app.");
    if (!isRealAddress(user.email)) throw new UserError(`Je e-mailadres (${user.email}) is geen echte mailbox.`);
    const mail = await reminderFor({ id: user.id, name: user.name, role: user.role }, await appUrl());
    await sendMail({ to: user.email, subject: `[Test] ${mail.subject}`, text: mail.text, html: mail.html });
    await logAudit({ user, action: "CREATE", entityType: "Reminder", entityId: user.id, summary: `Testmail herinnering verstuurd aan ${user.email}` });
    return `Testmail verstuurd naar ${user.email}.`;
  });
}
