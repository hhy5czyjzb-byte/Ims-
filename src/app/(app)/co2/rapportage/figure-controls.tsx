"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { FigureAlign, FigureKey, FigureSize } from "@/lib/co2-report-photos";
import { shrink } from "@/components/review/image-shrink";
import { saveReportFigure, uploadReportInlineImage } from "./actions";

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
export function FigureControls({
  id,
  size,
  align,
  hidden,
  image,
}: {
  id: FigureKey;
  size: FigureSize;
  align: FigureAlign;
  hidden: boolean;
  image: string | null;
}) {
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
  // Eigen afbeelding in plaats van de figuur van de app (bijv. het PDCA-plaatje uit het eigen verslag).
  const replace = (file?: File) => {
    if (!file) return;
    start(async () => {
      setError(null);
      const { file: small } = await shrink(file, "photo", file.name);
      const fd = new FormData();
      fd.set("image", small, file.name);
      const up = await uploadReportInlineImage(fd);
      const imageId = up.src?.split("/").pop();
      if (up.error || !imageId) {
        setError(up.error ?? "Uploaden mislukt.");
        return;
      }
      const res = await saveReportFigure(id, { image: imageId });
      if (res?.error) setError(res.error);
      router.refresh();
    });
  };
  const Btn = ({ on, active, title, children }: { on: () => void; active?: boolean; title: string; children: React.ReactNode }) => (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      disabled={pending}
      onClick={on}
      className={`rounded border px-2 py-0.5 shadow-sm ${
        active ? "border-brand-red bg-brand-red text-white" : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100"
      }`}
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
      <label
        className="cursor-pointer rounded border border-neutral-300 bg-white px-2 py-0.5 text-neutral-700 shadow-sm hover:bg-neutral-100"
        title="Eigen afbeelding in plaats van deze figuur"
      >
        🖼 {image ? "Andere afbeelding" : "Vervangen door afbeelding"}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={pending}
          onChange={(e) => {
            replace(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {image && (
        <Btn on={() => save({ image: null })} title="De figuur van de app weer tonen">
          Figuur van de app terug
        </Btn>
      )}
      <span className="mx-1 h-3 w-px bg-neutral-300" aria-hidden />
      <Btn on={() => save({ hidden: true })} title="Figuur uit het verslag halen">
        Verbergen
      </Btn>
      {pending && <span className="ml-1 text-neutral-400">Bezig…</span>}
      {error && <span className="ml-1 text-red-700">{error}</span>}
    </div>
  );
}
