"use client";

import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";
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
  const cls = variant === "primary" ? "btn" : variant === "secondary" ? "btn-secondary" : "btn-link";
  return (
    <button
      type="submit"
      name={name}
      value={value}
      disabled={pending}
      className={`${cls} ${className ?? ""}`}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? "Bezig…" : children}
    </button>
  );
}
