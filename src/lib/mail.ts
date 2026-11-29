import nodemailer from "nodemailer";

/**
 * E-mail versturen via SMTP (bijv. Microsoft 365: smtp.office365.com, poort 587, met een (gedeelde) mailbox).
 * Instellingen alleen in de omgeving (.env / Vercel): SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, MAIL_FROM.
 * Zonder instellingen verstuurt de app niets; dan opent QHSE de mail in het eigen mailprogramma (mailto) of kopieert de link.
 */

const cfg = () => ({
  host: process.env.SMTP_HOST?.trim() ?? "",
  port: Number(process.env.SMTP_PORT ?? 587) || 587,
  user: process.env.SMTP_USER?.trim() ?? "",
  pass: process.env.SMTP_PASSWORD ?? "",
  from: process.env.MAIL_FROM?.trim() ?? "",
});

export const mailConfigured = () => {
  const c = cfg();
  return !!c.host && !!c.from;
};

export async function sendMail(msg: { to: string; subject: string; text: string; html: string }): Promise<void> {
  const c = cfg();
  if (!c.host || !c.from) throw new Error("E-mail is niet ingesteld (SMTP_HOST en MAIL_FROM).");
  const transport = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.port === 465,
    // Met inloggegevens altijd versleuteld (STARTTLS), zodat het wachtwoord nooit onversleuteld gaat.
    requireTLS: !!c.user && c.port !== 465,
    auth: c.user ? { user: c.user, pass: c.pass } : undefined,
    // Geen bestanden of URL's als bijlage/inhoud laten ophalen.
    disableFileAccess: true,
    disableUrlAccess: true,
  });
  await transport.sendMail({ from: c.from, to: msg.to, subject: msg.subject, text: msg.text, html: msg.html });
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Eenvoudige mail in de huisstijl (rode balk, knop), met dezelfde tekst als platte tekst. */
export function brandMail(p: { greeting: string; paragraphs: string[]; button: { label: string; url: string }; footer: string }) {
  const text = [p.greeting, "", ...p.paragraphs.flatMap((x) => [x, ""]), `${p.button.label}: ${p.button.url}`, "", p.footer].join("\n");
  const html = `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#222">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="background:#e30613;height:8px"></td></tr>
<tr><td style="padding:24px 28px 8px;font-size:18px;font-weight:bold;color:#c00d0d">Rouwmaat Groep · Integraal managementsysteem</td></tr>
<tr><td style="padding:8px 28px;font-size:14px;line-height:1.5">
<p>${esc(p.greeting)}</p>${p.paragraphs.map((x) => `<p>${esc(x)}</p>`).join("")}
<p style="margin:24px 0"><a href="${esc(p.button.url)}" style="background:#e30613;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-weight:bold;display:inline-block">${esc(p.button.label)}</a></p>
<p style="font-size:12px;color:#666">Werkt de knop niet? Kopieer dan deze link in je browser:<br>${esc(p.button.url)}</p>
</td></tr>
<tr><td style="padding:16px 28px 24px;font-size:12px;color:#666">${esc(p.footer)}</td></tr>
<tr><td style="background:#c00d0d;height:6px"></td></tr>
</table></td></tr></table></body></html>`;
  return { text, html };
}
