"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FigureAlign, FigureKey, FigureSize } from "@/lib/co2-report-photos";
import { saveReportFigure } from "./actions";

const SIZES: [FigureSize, string][] = [
  ["sm", "Klein"],
  ["md", "Middel"],
  ["lg", "Groot"],
];
const ALIGNS: [FigureAlign, string][] = [
  ["left", "Links"],
  ["center", "Midden"],
  ["right", "Rechts"],
];

/** Balkje onder een figuur (alleen op het scherm, alleen voor QHSE): grootte, plaats, verbergen/tonen. */
export function FigureControls({ id, size, align, hidden }: { id: FigureKey; size: FigureSize; align: FigureAlign; hidden: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const save = (patch: Parameters<typeof saveReportFigure>[1]) =>
    start(async () => {
      setError(null);
      const res = await saveReportFigure(id, patch);
      if (res?.error) setError(res.error);
      router.refresh();
    });
  const Btn = ({ on, active, title, children }: { on: () => void; active?: boolean; title: string; children: React.ReactNode }) => (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      disabled={pending}
      onClick={on}
      className={`rounded px-2 py-0.5 ${active ? "bg-brand-red text-white" : "text-neutral-600 hover:bg-neutral-200"}`}
    >
      {children}
    </button>
  );
  if (hidden)
    return (
      <span className="inline-flex items-center gap-2">
        <Btn on={() => save({ hidden: false })} title="Figuur weer in het verslag zetten">
          Tonen
        </Btn>
        {error && <span className="text-red-700">{error}</span>}
      </span>
    );
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1 rounded-md bg-neutral-50 px-2 py-1 text-xs print:hidden" role="toolbar" aria-label="Figuur">
      <span className="mr-1 font-semibold text-neutral-500">Figuur:</span>
      {SIZES.map(([v, l]) => (
        <Btn key={v} on={() => save({ size: v })} active={size === v} title={`Grootte: ${l.toLowerCase()}`}>
          {l}
        </Btn>
      ))}
      <span className="mx-1 h-3 w-px bg-neutral-300" aria-hidden />
      {ALIGNS.map(([v, l]) => (
        <Btn key={v} on={() => save({ align: v })} active={align === v} title={`Plaats: ${l.toLowerCase()}`}>
          {l}
        </Btn>
      ))}
      <span className="mx-1 h-3 w-px bg-neutral-300" aria-hidden />
      <Btn on={() => save({ hidden: true })} title="Figuur uit het verslag halen">
        Verbergen
      </Btn>
      {pending && <span className="ml-1 text-neutral-400">Bezig…</span>}
      {error && <span className="ml-1 text-red-700">{error}</span>}
    </div>
  );
}
