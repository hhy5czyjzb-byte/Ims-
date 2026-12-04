"use client";

import { askConfirm } from "@/components/confirm-dialog";
import { useState, useTransition } from "react";
import { Form } from "@/components/form";
import { SubmitButton } from "@/components/submit-button";
import { revokeUserPassword, sendUserPasswordLink, setUserPassword, suggestPassword, type PasswordLinkResult } from "../../actions";

const fmt = (iso: string) => new Date(iso).toLocaleString("nl-NL", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Amsterdam" });

/**
 * Inloggen met e-mail en wachtwoord voor een gebruiker: uitnodiging (opnieuw) versturen, vast wachtwoord instellen
 * (bijv. de auditor) of het wachtwoord intrekken.
 */
export function PasswordAccess(props: {
  userId: string;
  email: string;
  isSelf: boolean;
  hasPassword: boolean;
  passwordSetAt: string | null;
  openLink: { purpose: string; createdAt: string; expiresAt: string } | null;
  mailConfigured: boolean;
  passwordMode: boolean;
  isAuditor: boolean;
}) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<PasswordLinkResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [suggested, setSuggested] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);

  const send = () =>
    start(async () => {
      setCopied(false);
      setResult(await sendUserPasswordLink(props.userId));
    });

  return (
    <div className="space-y-4 text-sm">
      {!props.passwordMode && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
          Inloggen met e-mail en wachtwoord werkt alleen online in de wachtwoordmodus (AUTH_MODE=&quot;password&quot;). Je kunt het hier al voorbereiden.
        </p>
      )}
      <p>
        Status:{" "}
        {props.hasPassword ? (
          <strong className="text-green-700">wachtwoord ingesteld{props.passwordSetAt ? ` op ${fmt(props.passwordSetAt)}` : ""}</strong>
        ) : (
          <strong className="text-neutral-700">nog geen wachtwoord (kan niet inloggen)</strong>
        )}
        {props.openLink && (
          <span className="block text-xs text-neutral-500">
            {props.openLink.purpose === "INVITE" ? "Uitnodiging" : "Wachtwoordlink"} verstuurd op {fmt(props.openLink.createdAt)}, nog niet gebruikt, geldig tot{" "}
            {fmt(props.openLink.expiresAt)}.
          </span>
        )}
      </p>

      {/* 1. Uitnodiging / opnieuw versturen */}
      <div className="rounded-lg border border-neutral-200 p-3">
        <div className="font-semibold">{props.hasPassword ? "Wachtwoord vergeten?" : "Uitnodigen"}</div>
        <p className="mb-2 text-xs text-neutral-600">
          {props.hasPassword
            ? "Stuur een nieuwe link waarmee de persoon zelf een nieuw wachtwoord instelt. Het huidige wachtwoord blijft werken tot het nieuwe is ingesteld."
            : "Stuur een link waarmee de persoon zelf een wachtwoord instelt (geldig 7 dagen, werkt één keer)."}{" "}
          {props.mailConfigured
            ? `De mail gaat naar ${props.email}.`
            : "Er is nog geen mailserver ingesteld: je krijgt de link en een knop om de mail in je eigen mailprogramma te openen."}
        </p>
        <button type="button" className="btn" onClick={send} disabled={pending}>
          {pending
            ? "Bezig…"
            : props.hasPassword
              ? "Nieuwe wachtwoordlink versturen"
              : props.openLink
                ? "Uitnodiging opnieuw versturen"
                : "Uitnodiging versturen"}
        </button>
        {result?.error && (
          <p role="alert" className="mt-2 text-brand-red-dark">
            {result.error}
          </p>
        )}
        {result?.url && (
          <div className="mt-3 space-y-2 rounded-md bg-neutral-50 p-3">
            {result.mailed ? (
              <p className="text-green-700">
                ✓ E-mail verstuurd naar {props.email}. De link is geldig tot {fmt(result.expiresAt!)}.
              </p>
            ) : (
              <>
                <p role="alert" className="rounded border border-amber-300 bg-amber-50 px-2 py-1 font-semibold text-amber-900">
                  Let op: er is géén e-mail verstuurd. {result.mailError ?? "Er is nog geen mailserver ingesteld; stuur de link zelf door."}
                </p>
                <p>
                  Klik op <strong>Mail openen in Outlook</strong> (de tekst staat er al in) en verstuur hem, of kopieer de link. Stuur hem naar {props.email};
                  geldig tot {fmt(result.expiresAt!)}, werkt één keer.
                </p>
                <input readOnly value={result.url} className="input font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                <div className="flex flex-wrap gap-2">
                  <a href={result.mailto} className="btn">
                    Mail openen in Outlook
                  </a>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      await navigator.clipboard.writeText(result.url!);
                      setCopied(true);
                    }}
                  >
                    {copied ? "✓ Gekopieerd" : "Link kopiëren"}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* 2. Vast wachtwoord (bijv. auditor) */}
      <div className="rounded-lg border border-neutral-200 p-3">
        <div className="font-semibold">Vast wachtwoord instellen</div>
        <p className="mb-2 text-xs text-neutral-600">
          {props.isAuditor
            ? "Voor de auditor: een vaste inlog met een vast wachtwoord. Geef het wachtwoord apart door (bijv. telefonisch of via een ander bericht dan het e-mailadres)."
            : "Je stelt zelf het wachtwoord in en geeft het door. Liever een uitnodiging, zodat alleen de persoon zelf het wachtwoord kent."}
        </p>
        <Form action={setUserPassword.bind(null, props.userId)} resetOnSuccess className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="label">Wachtwoord (min. 12 tekens)</span>
            <input
              name="password"
              type="text"
              autoComplete="new-password"
              required
              minLength={12}
              defaultValue={suggested ?? ""}
              key={suggested ?? "leeg"}
              className="input font-mono"
            />
          </label>
          <label className="block">
            <span className="label">Nogmaals</span>
            <input
              name="password2"
              type="text"
              autoComplete="new-password"
              required
              minLength={12}
              defaultValue={suggested ?? ""}
              key={`2${suggested ?? "leeg"}`}
              className="input font-mono"
            />
          </label>
          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <SubmitButton>Wachtwoord opslaan</SubmitButton>
            <button type="button" className="btn-secondary" onClick={() => start(async () => setSuggested(await suggestPassword()))}>
              Sterk wachtwoord voorstellen
            </button>
          </div>
        </Form>
        {suggested && <p className="mt-2 text-xs text-neutral-600">Noteer het voorgestelde wachtwoord vóór het opslaan; het wordt daarna niet meer getoond.</p>}
      </div>

      {/* 3. Intrekken */}
      {props.hasPassword && !props.isSelf && (
        <div className="rounded-lg border border-neutral-200 p-3">
          <div className="font-semibold">Wachtwoord intrekken</div>
          <p className="mb-2 text-xs text-neutral-600">
            De persoon kan dan niet meer inloggen; wie nu is ingelogd, wordt bij de volgende klik uitgelogd. Bijvoorbeeld na afloop van een audit.
          </p>
          <button
            type="button"
            className="btn-secondary"
            disabled={pending}
            onClick={async () => {
              if (!(await askConfirm("Wachtwoord intrekken? De persoon kan daarna niet meer inloggen."))) return;
              start(async () => {
                const r = await revokeUserPassword(props.userId);
                setRevokeError(r?.error ?? null);
              });
            }}
          >
            Wachtwoord intrekken
          </button>
          {revokeError && <p className="mt-2 text-brand-red-dark">{revokeError}</p>}
        </div>
      )}
    </div>
  );
}
