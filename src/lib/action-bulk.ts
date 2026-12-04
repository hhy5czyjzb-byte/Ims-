import type { ActionKind, ActionPriority, ActionStatus } from "@prisma/client";
import { rootCauseProblem } from "./corrective";

/** id van het formulier "meerdere acties tegelijk"; de vinkjes in de tabel horen erbij via `form=`. */
export const BULK_FORM_ID = "acties-tegelijk";

/** Wijziging voor meerdere acties tegelijk (actielijst). `undefined` = niet wijzigen. */
export type BulkChange = {
  /** Gebruiker als eigenaar, of `null` = geen eigenaar. */
  ownerId?: string | null;
  /** Nieuwe deadline, of `null` = deadline weghalen. */
  deadline?: Date | null;
  status?: ActionStatus;
  priority?: ActionPriority;
};

export type BulkAction = {
  id: string;
  number: number;
  kind: ActionKind;
  status: ActionStatus;
  priority: ActionPriority;
  ownerId: string | null;
  ownerText: string | null;
  deadline: Date | null;
  rootCause: string | null;
  completedAt: Date | null;
};

export type BulkData = {
  ownerId?: string | null;
  ownerText?: string | null;
  deadline?: Date | null;
  status?: ActionStatus;
  priority?: ActionPriority;
  completedAt?: Date | null;
};

export type BulkPlanItem = { action: BulkAction; data: BulkData } | { action: BulkAction; skip: string };

export function isEmptyChange(change: BulkChange): boolean {
  return change.ownerId === undefined && change.deadline === undefined && change.status === undefined && change.priority === undefined;
}

/**
 * Per actie wat er verandert, of waarom hij wordt overgeslagen (geen recht, corrigerende maatregel zonder oorzaak op Gereed).
 * Acties waarbij niets verandert, worden overgeslagen zonder melding (`data` leeg).
 */
export function bulkPlan(actions: BulkAction[], change: BulkChange, canEdit: (a: BulkAction) => boolean, now = new Date()): BulkPlanItem[] {
  return actions.map((action) => {
    if (!canEdit(action)) return { action, skip: "geen recht" };
    if (change.status) {
      const problem = rootCauseProblem(action.kind, action.rootCause, change.status);
      if (problem) return { action, skip: "oorzaak nog niet ingevuld" };
    }
    const data: BulkData = {};
    if (change.ownerId !== undefined) {
      if (change.ownerId !== action.ownerId) data.ownerId = change.ownerId;
      // Een gebruiker als eigenaar vervangt een eigenaar als tekst; "geen eigenaar" wist beide.
      if (action.ownerText) {
        data.ownerText = null;
        data.ownerId = change.ownerId;
      }
    }
    if (change.deadline !== undefined && (change.deadline?.getTime() ?? null) !== (action.deadline?.getTime() ?? null)) data.deadline = change.deadline;
    if (change.status && change.status !== action.status) {
      data.status = change.status;
      data.completedAt = change.status === "DONE" ? (action.completedAt ?? now) : null;
    }
    if (change.priority && change.priority !== action.priority) data.priority = change.priority;
    return { action, data };
  });
}

/** Korte melding na het toepassen: "5 acties gewijzigd. Overgeslagen: #3, #7 (geen recht)". */
export function bulkSummary(plan: BulkPlanItem[]): string {
  const changed = plan.filter((p) => "data" in p && Object.keys(p.data).length > 0).length;
  const same = plan.filter((p) => "data" in p && Object.keys(p.data).length === 0).length;
  const reasons = new Map<string, number[]>();
  for (const p of plan) if ("skip" in p) reasons.set(p.skip, [...(reasons.get(p.skip) ?? []), p.action.number]);
  const parts = [`${changed} ${changed === 1 ? "actie" : "acties"} gewijzigd.`];
  if (same) parts.push(`${same} ongewijzigd (stond al zo).`);
  for (const [reason, numbers] of reasons) parts.push(`Overgeslagen (${reason}): ${numbers.map((n) => `#${n}`).join(", ")}.`);
  return parts.join(" ");
}
