import { headers } from "next/headers";
import { prisma } from "@/lib/db";
import { brandMail, mailConfigured, sendMail } from "@/lib/mail";
import { hashToken, newToken } from "@/lib/passwords";
import { ROLE_LABEL } from "@/lib/labels";
import type { Role } from "@prisma/client";

/**
 * Eenmalige links om een wachtwoord in te stellen: uitnodiging (nieuwe gebruiker) of nieuw wachtwoord (vergeten).
 * Een nieuwe link maakt eerdere, nog niet gebruikte links van die gebruiker ongeldig.
 */

export type LinkPurpose = "INVITE" | "RESET";
export const LINK_DAYS = 7;
/** Zelf aangevraagd via "Wachtwoord vergeten?": korter geldig. */
export const SELF_RESET_MINUTES = 60;

/** Adres van de app voor in de link: NEXTAUTH_URL, anders het adres waarop dit verzoek binnenkwam. */
export async function appUrl(): Promise<string> {
  const fromEnv = process.env.NEXTAUTH_URL?.replace(/\/+$/, "");
  if (fromEnv && !/localhost|127\.0\.0\.1/.test(fromEnv)) return fromEnv;
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? (host?.startsWith("localhost") || host?.startsWith("127.") ? "http" : "https");
  return host ? `${proto}://${host}` : (fromEnv ?? "http://localhost:3000");
}

export async function createPasswordLink(userId: string, purpose: LinkPurpose, createdById: string | null, minutes = LINK_DAYS * 24 * 60) {
  const { token, hash } = newToken();
  const expiresAt = new Date(Date.now() + minutes * 60_000);
  await prisma.$transaction([
    prisma.passwordToken.deleteMany({ where: { userId, usedAt: null } }),
    prisma.passwordToken.create({ data: { tokenHash: hash, userId, purpose, expiresAt, createdById } }),
  ]);
  return { url: `${await appUrl()}/wachtwoord-instellen?code=${token}`, expiresAt };
}

/** Geldige link (bestaat, niet gebruikt, niet verlopen, gebruiker actief) of null. */
export async function findValidToken(code: string) {
  if (!/^[A-Za-z0-9_-]{30,100}$/.test(code)) return null;
  const t = await prisma.passwordToken.findUnique({
    where: { tokenHash: hashToken(code) },
    include: { user: { select: { id: true, name: true, email: true, active: true, passwordHash: true } } },
  });
  if (!t || t.usedAt || t.expiresAt < new Date() || !t.user.active) return null;
  return t;
}

/** Tekst van de mail (ook voor mailto als er geen mailserver is ingesteld). */
export function linkMail(p: {
  name: string;
  email: string;
  role: Role;
  roleName?: string;
  purpose: LinkPurpose;
  url: string;
  expiresAt: Date;
  minutes?: number;
}) {
  const until = p.expiresAt.toLocaleString("nl-NL", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Amsterdam" });
  const subject = p.purpose === "INVITE" ? "Uitnodiging IMS Rouwmaat Groep: stel je wachtwoord in" : "IMS Rouwmaat Groep: nieuw wachtwoord instellen";
  const paragraphs =
    p.purpose === "INVITE"
      ? [
          `Je hebt toegang gekregen tot het integraal managementsysteem (IMS) van Rouwmaat Groep, met de rol ${p.roleName ?? ROLE_LABEL[p.role]}.`,
          `Stel via de knop hieronder je eigen wachtwoord in (minimaal 12 tekens). Daarna log je in met je e-mailadres ${p.email} en dat wachtwoord.`,
          `De link werkt één keer en is geldig tot ${until}.`,
        ]
      : [
          "Er is een nieuw wachtwoord voor je aangevraagd voor het integraal managementsysteem (IMS) van Rouwmaat Groep.",
          `Stel via de knop hieronder een nieuw wachtwoord in (minimaal 12 tekens). De link werkt één keer en is geldig tot ${until}.`,
          "Heb je dit niet aangevraagd? Dan hoef je niets te doen; je huidige wachtwoord blijft werken.",
        ];
  const { text, html } = brandMail({
    greeting: `Beste ${p.name},`,
    paragraphs,
    button: { label: p.purpose === "INVITE" ? "Wachtwoord instellen" : "Nieuw wachtwoord instellen", url: p.url },
    footer: "Met vriendelijke groet, QHSE · Rouwmaat Groep",
  });
  return { subject, text, html };
}

/** Link maken en mailen (als de mailserver is ingesteld); anders de tekst teruggeven voor mailto/kopiëren. */
export async function sendPasswordLink(
  user: { id: string; name: string; email: string; role: Role },
  purpose: LinkPurpose,
  createdById: string | null,
  minutes?: number,
) {
  const link = await createPasswordLink(user.id, purpose, createdById, minutes);
  const custom = await prisma.user.findUnique({ where: { id: user.id }, select: { customRole: { select: { name: true } } } });
  const mail = linkMail({ ...user, roleName: custom?.customRole?.name, purpose, ...link });
  let mailed = false;
  let mailError: string | null = null;
  if (mailConfigured()) {
    try {
      await sendMail({ to: user.email, ...mail });
      mailed = true;
    } catch (e) {
      console.error("[mail] versturen mislukt", e);
      mailError = "De e-mail kon niet worden verstuurd (controleer de mailinstellingen).";
    }
  }
  return { ...link, mail, mailed, mailError };
}
