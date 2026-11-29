import Link from "next/link";
import { AuthShell } from "@/app/login/auth-shell";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { findValidToken } from "@/lib/password-links";
import { MIN_USER_PASSWORD } from "@/lib/passwords";
import { setPasswordWithToken } from "./actions";

export const metadata = { title: "Wachtwoord instellen" };

export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code = "" } = await searchParams;
  const t = await findValidToken(code);
  if (!t)
    return (
      <AuthShell title="Link niet meer geldig">
        <p className="rounded-md bg-neutral-100 px-3 py-2 text-sm text-neutral-700">
          Deze link is verlopen of al gebruikt. Vraag QHSE om een nieuwe uitnodiging of wachtwoordlink.
        </p>
        <p className="mt-4 text-center text-sm">
          <Link href="/login">Naar inloggen</Link>
        </p>
      </AuthShell>
    );
  return (
    <AuthShell title={t.user.passwordHash ? "Nieuw wachtwoord instellen" : "Welkom! Stel je wachtwoord in"} intro={`Voor ${t.user.name} (${t.user.email})`}>
      <Form action={setPasswordWithToken.bind(null, code)} className="space-y-3">
        <input type="text" name="username" autoComplete="username" defaultValue={t.user.email} hidden readOnly />
        <label className="block">
          <span className="label">Nieuw wachtwoord</span>
          <input name="password" type="password" required minLength={MIN_USER_PASSWORD} autoComplete="new-password" className="input" />
          <span className="mt-1 block text-xs text-neutral-500">
            Minimaal {MIN_USER_PASSWORD} tekens. Tip: een zin van een paar woorden is sterk en makkelijk te onthouden.
          </span>
        </label>
        <label className="block">
          <span className="label">Nogmaals</span>
          <input name="password2" type="password" required minLength={MIN_USER_PASSWORD} autoComplete="new-password" className="input" />
        </label>
        <SubmitButton className="w-full py-2.5">Wachtwoord opslaan</SubmitButton>
      </Form>
    </AuthShell>
  );
}
