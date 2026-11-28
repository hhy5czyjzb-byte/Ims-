"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shrink } from "@/components/review/image-shrink";
import { REPORT_PHOTO_SLOTS, reportImageUrl, type ReportImages } from "@/lib/co2-report-photos";
import { removeReportImage, uploadReportImage } from "../actions";

/** Foto per plek in het jaarverslag: kiezen (verkleind in de browser), vervangen of weghalen. */
export function ReportPhotos({ images }: { images: ReportImages }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [, start] = useTransition();

  const upload = (slot: string, file?: File) => {
    if (!file) return;
    setError(null);
    setBusy(slot);
    start(async () => {
      const { file: small, width, height } = await shrink(file, slot === "signature" ? "logo" : "photo", file.name);
      const fd = new FormData();
      fd.set("slot", slot);
      fd.set("image", small, file.name);
      fd.set("width", String(width));
      fd.set("height", String(height));
      const res = await uploadReportImage(fd);
      if (res.error) setError(res.error);
      setBusy(null);
      router.refresh();
    });
  };
  const remove = (slot: string) => {
    setBusy(slot);
    start(async () => {
      const res = await removeReportImage(slot);
      if (res?.error) setError(res.error);
      setBusy(null);
      router.refresh();
    });
  };

  return (
    <section className="card mb-6 print:hidden">
      <h2 className="mb-1">Foto&apos;s</h2>
      <p className="mb-3 text-sm text-neutral-600">
        Per onderdeel een foto, zoals in het jaarverslag. De foto komt rechts naast de tekst in een afgeronde vorm. Foto&apos;s bij de maatregelen zet je in een
        tekst met bijvoorbeeld <code>[foto:maatregel1]</code> op een eigen regel.
      </p>
      {error && <p className="mb-3 rounded bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {REPORT_PHOTO_SLOTS.map((s) => {
          const id = images[s.key];
          return (
            <li key={s.key} className="flex items-center gap-3 rounded-lg border border-neutral-200 p-2">
              {id ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={reportImageUrl(id)}
                  alt=""
                  className={`size-16 shrink-0 rounded-md ${s.key === "signature" ? "bg-neutral-50 object-contain" : "object-cover"}`}
                />
              ) : (
                <span className="flex size-16 shrink-0 items-center justify-center rounded-md border border-dashed border-neutral-300 text-xs text-neutral-400">
                  geen
                </span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm leading-snug font-medium">{s.label}</div>
                <div className="mt-1 flex flex-wrap gap-2 text-xs">
                  <label className="cursor-pointer text-brand-red-dark hover:underline">
                    {busy === s.key ? "Bezig…" : id ? "Vervangen" : "Foto kiezen"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="sr-only"
                      disabled={busy !== null}
                      onChange={(e) => {
                        upload(s.key, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {id && (
                    <button
                      type="button"
                      className="text-neutral-500 hover:text-red-700 hover:underline"
                      disabled={busy !== null}
                      onClick={() => remove(s.key)}
                    >
                      Weghalen
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
