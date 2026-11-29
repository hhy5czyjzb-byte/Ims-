import Link from "next/link";
import { AuthShell } from "@/app/login/auth-shell";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { authMode } from "@/lib/env";
import { mailConfigured } from "@/lib/mail";
import { requestPasswordReset } from "../wachtwoord-instellen/actions";

export const metadata = { title: "Wachtwoord vergeten" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ verstuurd?: string }> }) {
  const { verstuurd } = await searchParams;
  const canMail = authMode === "password" && mailConfigured();
  return (
    <AuthShell title="Wachtwoord vergeten">
      {verstuurd ? (
        <p className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-900">
          Als dit e-mailadres bij ons bekend is, ontvang je binnen enkele minuten een e-mail met een link om een nieuw wachtwoord in te stellen (één uur
          geldig). Geen mail ontvangen? Kijk in je ongewenste e-mail of vraag QHSE om een nieuwe link.
        </p>
      ) : canMail ? (
        <Form action={requestPasswordReset} className="space-y-3">
          <p className="text-sm text-neutral-600">Vul je e-mailadres in. Je ontvangt een link om een nieuw wachtwoord in te stellen.</p>
          <label className="block">
            <span className="label">E-mailadres</span>
            <input name="email" type="email" required autoComplete="username" className="input" />
          </label>
          <SubmitButton className="w-full py-2.5">Link versturen</SubmitButton>
        </Form>
      ) : (
        <p className="rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
          Vraag QHSE om een nieuwe wachtwoordlink (Stamgegevens → Gebruikers → jouw naam → &ldquo;Nieuwe wachtwoordlink versturen&rdquo;).
        </p>
      )}
      <p className="mt-4 text-center text-sm">
        <Link href="/login">Terug naar inloggen</Link>
      </p>
    </AuthShell>
  );
}
