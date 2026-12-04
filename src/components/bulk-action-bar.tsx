"use client";

import { askConfirm } from "@/components/confirm-dialog";
import { useEffect, useState, useTransition, type FormEvent } from "react";
import type { MessageResult } from "@/lib/message-action";
import { BULK_FORM_ID } from "@/lib/action-bulk";

function boxes(): HTMLInputElement[] {
  return [...document.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name=ids][form=${BULK_FORM_ID}]`)];
}

/** Telt de aangevinkte acties en houdt "alles selecteren" bij. */
function useSelection() {
  const [state, setState] = useState({ checked: 0, total: 0 });
  useEffect(() => {
    const update = () => {
      const all = boxes();
      setState({ checked: all.filter((b) => b.checked).length, total: all.length });
    };
    update();
    document.addEventListener("change", update);
    document.addEventListener("ims-bulk-change", update);
    return () => {
      document.removeEventListener("change", update);
      document.removeEventListener("ims-bulk-change", update);
    };
  }, []);
  return state;
}

function setAll(on: boolean) {
  for (const b of boxes()) b.checked = on;
  document.dispatchEvent(new Event("ims-bulk-change"));
}

/** Vinkje in de kop van de tabel: alle (zichtbare) acties aan/uit. */
export function BulkSelectAll() {
  const { checked, total } = useSelection();
  return (
    <input
      type="checkbox"
      aria-label="Alle acties selecteren"
      className="size-4 align-middle"
      checked={total > 0 && checked === total}
      ref={(el) => {
        if (el) el.indeterminate = checked > 0 && checked < total;
      }}
      onChange={(e) => setAll(e.target.checked)}
      disabled={total === 0}
    />
  );
}

/**
 * Balk boven de actielijst om meerdere acties tegelijk te wijzigen. De vinkjes staan in de tabel
 * (`name="ids" form={BULK_FORM_ID}`), dit formulier stuurt ze mee met eigenaar, deadline, status en prioriteit.
 */
export function BulkActionBar(props: {
  action: (formData: FormData) => Promise<MessageResult>;
  users: { value: string; label: string }[];
  statuses: { value: string; label: string }[];
  priorities: { value: string; label: string }[];
}) {
  const { checked, total } = useSelection();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<MessageResult | null>(null);
  const [clearDeadline, setClearDeadline] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const status = data.get("status");
    if (status === "DONE" || status === "CANCELLED") {
      const label = status === "DONE" ? "Gereed" : "Vervallen";
      if (!(await askConfirm(`${checked} ${checked === 1 ? "actie" : "acties"} op ${label} zetten?`))) return;
    }
    setResult(null);
    start(async () => {
      const r = await props.action(data);
      setResult(r);
      if (!r.error) {
        form.reset();
        setClearDeadline(false);
        setAll(false);
      }
    });
  }

  if (total === 0) return null;
  return (
    <form
      id={BULK_FORM_ID}
      onSubmit={onSubmit}
      aria-busy={pending}
      className={`mb-3 rounded-md border px-3 py-2 print:hidden ${checked ? "border-brand-red/40 bg-red-50/40" : "border-neutral-200 bg-neutral-50"}`}
      aria-label="Meerdere acties tegelijk wijzigen"
    >
      <div className="flex flex-wrap items-end gap-2">
        <div className="mr-2 self-center text-sm">
          <strong className="tabular-nums">{checked}</strong> van {total} geselecteerd
          <span className="ml-2 text-xs">
            <button type="button" className="btn-link px-0 text-xs" onClick={() => setAll(true)}>
              alles
            </button>
            {checked > 0 && (
              <>
                {" · "}
                <button type="button" className="btn-link px-0 text-xs" onClick={() => setAll(false)}>
                  niets
                </button>
              </>
            )}
          </span>
        </div>
        <label className="text-xs text-neutral-600">
          Eigenaar
          <select name="owner" className="input mt-0.5 block w-44" defaultValue="" disabled={!checked}>
            <option value="">— niet wijzigen —</option>
            <option value="__geen">Geen eigenaar</option>
            {props.users.map((u) => (
              <option key={u.value} value={u.value}>
                {u.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-neutral-600">
          Deadline
          <input type="date" name="deadline" className="input mt-0.5 block w-40" disabled={!checked || clearDeadline} />
        </label>
        <label className="flex items-center gap-1 self-center pt-4 text-xs text-neutral-600">
          <input
            type="checkbox"
            name="clearDeadline"
            value="1"
            checked={clearDeadline}
            onChange={(e) => setClearDeadline(e.target.checked)}
            disabled={!checked}
          />
          weghalen
        </label>
        <label className="text-xs text-neutral-600">
          Status
          <select name="status" className="input mt-0.5 block w-36" defaultValue="" disabled={!checked}>
            <option value="">— niet wijzigen —</option>
            {props.statuses.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-neutral-600">
          Prioriteit
          <select name="priority" className="input mt-0.5 block w-32" defaultValue="" disabled={!checked}>
            <option value="">— niet wijzigen —</option>
            {props.priorities.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button className="btn" disabled={!checked || pending}>
          {pending ? "Bezig…" : `Toepassen op ${checked || ""} ${checked === 1 ? "actie" : "acties"}`.replace("  ", " ")}
        </button>
      </div>
      {!checked && !result && (
        <p className="mt-1 text-xs text-neutral-500">Vink acties aan in de lijst om eigenaar, deadline, status of prioriteit in één keer te wijzigen.</p>
      )}
      {result?.error && (
        <p role="alert" className="mt-1 text-sm text-brand-red-dark">
          {result.error}
        </p>
      )}
      {result?.message && (
        <p role="status" className="mt-1 text-sm text-green-700">
          ✓ {result.message}
        </p>
      )}
    </form>
  );
}
