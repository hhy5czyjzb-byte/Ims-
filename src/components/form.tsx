"use client";

import { createContext, useContext, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { ActionResult } from "@/lib/action-result";
import { useEditClose } from "@/components/edit-section";

const PendingContext = createContext(false);

/** True terwijl het omliggende <Form> bezig is met opslaan. */
export function useFormPending() {
  return useContext(PendingContext);
}

/**
 * Formulier voor een server-actie dat foutmeldingen bovenaan toont.
 * Gebruik in plaats van <form action={...}>.
 *
 * Bewust via onSubmit i.p.v. de action-prop: React 19 wist een formulier na
 * elke action-verzending, ook bij een foutmelding — dan is de invoer weg.
 * Hier blijft de invoer altijd staan bij een fout. Alleen formulieren met
 * `resetOnSuccess` (voor het toevoegen van nieuwe items) worden na succes geleegd;
 * wijzigformulieren niet, anders tonen ze kort de oude waarden.
 */
export function Form({
  action,
  children,
  className,
  resetOnSuccess = false,
  onSuccess,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  /** Na succesvol opslaan (bijv. een bewerkvak sluiten). */
  onSuccess?: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const closeHref = useEditClose();

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    // Met de ingedrukte knop erbij (name/value), bijv. "Opslaan" of "Opslaan en verder".
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    let formData: FormData;
    try {
      formData = new FormData(form, submitter);
    } catch {
      formData = new FormData(form);
      if (submitter?.name) formData.set(submitter.name, submitter.value);
    }
    startTransition(async () => {
      const result = await action(formData);
      if (result?.error) {
        setError(result.error);
      } else {
        setError(null);
        if (resetOnSuccess) form.reset();
        onSuccess?.();
        // In een wijzigvak bovenaan de pagina: na opslaan sluiten.
        if (closeHref) router.replace(closeHref, { scroll: false });
      }
    });
  }

  return (
    <PendingContext.Provider value={pending}>
      <form onSubmit={onSubmit} className={className} aria-busy={pending}>
        {error && (
          <div role="alert" className="col-span-full mb-1 rounded-md border border-brand-red/30 bg-red-50 px-3 py-2 text-sm text-brand-red-dark">
            {error}
          </div>
        )}
        {children}
      </form>
    </PendingContext.Provider>
  );
}
