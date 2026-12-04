"use client";

import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";

/**
 * Bevestigen in een eigen venster in de app in plaats van `window.confirm`: Safari (iPad/iPhone) en Chrome bieden aan om
 * de pop-ups van een pagina te blokkeren, en daarna geeft `confirm()` stil `false` terug, waardoor knoppen niets meer doen.
 * Gebruik: `if (!(await askConfirm("…verwijderen?"))) return;`.
 */
export function askConfirm(message: string, options: { confirmLabel?: string } = {}): Promise<boolean> {
  if (typeof document === "undefined") return Promise.resolve(false);
  return new Promise((resolve) => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (ok: boolean) => {
      root.unmount();
      host.remove();
      resolve(ok);
    };
    root.render(<ConfirmDialog message={message} confirmLabel={options.confirmLabel ?? confirmLabelFor(message)} onDone={done} />);
  });
}

/** "Verwijderen" bij een vraag over verwijderen of weghalen, anders "Ja, doorgaan". */
export function confirmLabelFor(message: string): string {
  if (/verwijder/i.test(message)) return "Verwijderen";
  if (/weghal|intrekken|intrek/i.test(message)) return "Ja";
  return "Ja, doorgaan";
}

function ConfirmDialog({ message, confirmLabel, onDone }: { message: string; confirmLabel: string; onDone: (ok: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDone(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onDone]);
  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4 print:hidden"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onDone(false);
      }}
    >
      <div role="alertdialog" aria-modal="true" aria-label="Bevestigen" className="w-full max-w-md rounded-lg bg-white p-5 shadow-xl">
        <p className="text-sm whitespace-pre-line text-neutral-800">{message}</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" className="btn-secondary" onClick={() => onDone(false)}>
            Annuleren
          </button>
          <button ref={okRef} type="button" className="btn" onClick={() => onDone(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
