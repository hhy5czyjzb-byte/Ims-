"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { logAudit } from "@/lib/audit";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { parseForm } from "@/lib/forms";
import { authMode, adminLogin } from "@/lib/env";
import { mailConfigured } from "@/lib/mail";
import { findValidToken, SELF_RESET_MINUTES, sendPasswordLink } from "@/lib/password-links";
import { hashPassword, passwordProblem } from "@/lib/passwords";

const schema = z.object({ password: z.string().max(200), password2: z.string().max(200) });

/** Wachtwoord instellen met een eenmalige link (uitnodiging of wachtwoord vergeten). */
export async function setPasswordWithToken(code: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const t = await findValidToken(code);
    if (!t) throw new UserError("Deze link is verlopen of al gebruikt. Vraag QHSE om een nieuwe link.");
    const { password, password2 } = parseForm(schema, formData);
    const problem = passwordProblem(password, password2, t.user.email);
    if (problem) throw new UserError(problem);
    const now = new Date();
    await prisma.$transaction([
      prisma.user.update({ where: { id: t.user.id }, data: { passwordHash: await hashPassword(password), passwordSetAt: now } }),
      prisma.passwordToken.update({ where: { id: t.id }, data: { usedAt: now } }),
      prisma.passwordToken.deleteMany({ where: { userId: t.user.id, usedAt: null } }),
    ]);
    await logAudit({
      user: { id: t.user.id, email: t.user.email },
      action: "UPDATE",
      entityType: "User",
      entityId: t.user.id,
      summary: `Wachtwoord ingesteld via ${t.purpose === "INVITE" ? "uitnodiging" : "wachtwoordlink"}`,
    });
    redirect("/login?wachtwoord=ingesteld");
  });
}

const forgotSchema = z.object({ email: z.string().trim().toLowerCase().email("Vul een geldig e-mailadres in.").max(200) });

/**
 * Wachtwoord vergeten (zelf aanvragen; alleen met een ingestelde mailserver). Altijd dezelfde melding, zodat niet
 * te zien is of een e-mailadres bestaat; maximaal 3 aanvragen per uur per gebruiker.
 */
export async function requestPasswordReset(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    if (authMode !== "password" || !mailConfigured()) throw new UserError("Wachtwoord vergeten kan nu alleen via QHSE.");
    const { email } = parseForm(forgotSchema, formData);
    if (email !== adminLogin.email) {
      const user = await prisma.user.findFirst({
        where: { email: { equals: email, mode: "insensitive" }, active: true, passwordHash: { not: null } },
        select: { id: true, name: true, email: true, role: true },
      });
      if (user) {
        const recent = await prisma.passwordToken.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3_600_000) } } });
        if (recent < 3) {
          const r = await sendPasswordLink(user, "RESET", null, SELF_RESET_MINUTES);
          await logAudit({
            user: { id: user.id, email: user.email },
            action: "UPDATE",
            entityType: "User",
            entityId: user.id,
            summary: `Wachtwoord vergeten: link ${r.mailed ? "gemaild" : "niet verstuurd (mailfout)"}`,
          });
        }
      }
    }
    redirect("/wachtwoord-vergeten?verstuurd=1");
  });
}
