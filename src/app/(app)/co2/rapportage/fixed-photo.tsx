"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shrink } from "@/components/review/image-shrink";
import type { FixedPhoto } from "@/lib/co2-report-photos";
import { removeReportImage, uploadReportImage } from "./actions";

/**
 * Foto wijzigen of weghalen op de plek zelf (voorblad, handtekening, slotpagina: daar staat geen tekst om een foto
 * in te zetten). Alleen op het scherm, alleen voor wie mag bewerken.
 */
export function FixedPhotoControl({ slot, hasPhoto, className = "" }: { slot: FixedPhoto; hasPhoto: boolean; className?: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const label = slot === "signature" ? "handtekening" : "foto";

  const upload = (file?: File) => {
    if (!file) return;
    setError(null);
    start(async () => {
      const { file: small, width, height } = await shrink(file, slot === "signature" ? "logo" : "photo", file.name);
      const fd = new FormData();
      fd.set("slot", slot);
      fd.set("image", small, file.name);
      fd.set("width", String(width));
      fd.set("height", String(height));
      const res = await uploadReportImage(fd);
      if (res.error) setError(res.error);
      router.refresh();
    });
  };
  const remove = () =>
    start(async () => {
      const res = await removeReportImage(slot);
      if (res?.error) setError(res.error);
      router.refresh();
    });

  return (
    <span className={`inline-flex flex-wrap items-center gap-3 text-xs print:hidden ${className}`}>
      <label className="cursor-pointer text-brand-red-dark hover:underline">
        {pending ? "Bezig…" : hasPhoto ? `${label[0].toUpperCase()}${label.slice(1)} wijzigen` : `${label[0].toUpperCase()}${label.slice(1)} toevoegen`}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          disabled={pending}
          onChange={(e) => {
            upload(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {hasPhoto && (
        <button type="button" onClick={remove} disabled={pending} className="text-neutral-500 hover:text-red-700 hover:underline">
          Weghalen
        </button>
      )}
      {error && <span className="text-red-700">{error}</span>}
    </span>
  );
}
