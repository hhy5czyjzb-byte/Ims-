import type { SupplierEvaluationStatus, SupplierStatus } from "@prisma/client";
import { SUPPLIER_EVALUATION_STATUS_LABEL, SUPPLIER_STATUS_LABEL } from "@/lib/labels";
import { certificateState, type Light } from "@/lib/supplier-evaluation";
import { Badge } from "@/components/ui";
import { formatDate } from "@/lib/format";

/** Kleuren: status (groen/oranje/rood) altijd met tekst erbij, nooit alleen kleur. */
export const VERDICT_CLASS: Record<SupplierStatus, string> = {
  NEW: "bg-neutral-100 text-neutral-700",
  APPROVED: "bg-green-100 text-green-800",
  CONDITIONAL: "bg-amber-100 text-amber-900",
  REJECTED: "bg-red-100 text-red-800",
};

export const EVAL_STATUS_CLASS: Record<SupplierEvaluationStatus, string> = {
  DRAFT: "bg-neutral-100 text-neutral-700",
  SUBMITTED: "bg-sky-100 text-sky-900",
  RELEASED: "bg-green-100 text-green-800",
};

export function VerdictBadge({ verdict, proposed }: { verdict: SupplierStatus | null; proposed?: SupplierStatus | null }) {
  if (verdict) return <Badge className={VERDICT_CLASS[verdict]}>{SUPPLIER_STATUS_LABEL[verdict]}</Badge>;
  if (proposed)
    return (
      <span className="text-xs text-neutral-500" title="Voorstel volgens de regels; definitief na vrijgeven">
        voorstel: {SUPPLIER_STATUS_LABEL[proposed].toLowerCase()}
      </span>
    );
  return <span className="text-xs text-neutral-400">—</span>;
}

export function EvalStatusBadge({ status }: { status: SupplierEvaluationStatus }) {
  return <Badge className={EVAL_STATUS_CLASS[status]}>{SUPPLIER_EVALUATION_STATUS_LABEL[status]}</Badge>;
}

const LIGHT: Record<Light, { dot: string; label: string }> = {
  green: { dot: "bg-green-600", label: "goed" },
  orange: { dot: "bg-amber-500", label: "matig" },
  red: { dot: "bg-brand-red", label: "slecht" },
  open: { dot: "bg-neutral-300", label: "open" },
  na: { dot: "bg-transparent ring-1 ring-neutral-300", label: "n.v.t." },
};

/** Stoplicht per categorie: bolletje + woord (kleurenblind-veilig). */
export function LightDot({ light, title }: { light: Light; title?: string }) {
  const l = LIGHT[light];
  return (
    <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap" title={title}>
      <span className={`inline-block size-3 rounded-full ${l.dot}`} aria-hidden />
      {l.label}
    </span>
  );
}

/** Geldig tot, met kleur: verlopen rood, binnen 60 dagen oranje. */
export function CertDate({ validUntil }: { validUntil: Date | null }) {
  const st = certificateState(validUntil);
  if (!validUntil) return <span className="text-xs text-neutral-500">geen einddatum</span>;
  const cls = st === "expired" ? "text-red-700 font-semibold" : st === "expiring" ? "text-amber-700 font-semibold" : "";
  return (
    <span className={cls}>
      {formatDate(validUntil)}
      {st === "expired" && " (verlopen)"}
      {st === "expiring" && " (verloopt binnenkort)"}
    </span>
  );
}
