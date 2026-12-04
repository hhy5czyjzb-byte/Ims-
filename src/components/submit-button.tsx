"use client";

import { askConfirm } from "@/components/confirm-dialog";
import { useFormStatus } from "react-dom";
import { useRef, type ReactNode } from "react";
import { useFormPending } from "@/components/form";

export function SubmitButton({
  children,
  variant = "primary",
  confirm,
  className,
  name,
  value,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary" | "link";
  confirm?: string;
  className?: string;
  /** Meegestuurd als deze knop is ingedrukt (bijv. name="next" value="milieu"). */
  name?: string;
  value?: string;
}) {
  const status = useFormStatus();
  const formPending = useFormPending();
  const pending = status.pending || formPending;
  const ref = useRef<HTMLButtonElement>(null);
  const confirmed = useRef(false);
  const cls = variant === "primary" ? "btn" : variant === "secondary" ? "btn-secondary" : "btn-link";
  return (
    <button
      ref={ref}
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={`${cls} ${className ?? ""}`}
      onClick={(e) => {
        if (!confirm || confirmed.current) return;
        // Eigen bevestigingsvenster (geen window.confirm, dat Safari kan blokkeren); bij "ja" opnieuw klikken = versturen met deze knop.
        e.preventDefault();
        void askConfirm(confirm).then((ok) => {
          if (!ok || !ref.current) return;
          confirmed.current = true;
          ref.current.click();
          confirmed.current = false;
        });
      }}
    >
      {pending ? "Bezig…" : children}
    </button>
  );
}
