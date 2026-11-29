"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { shrink } from "@/components/review/image-shrink";
import { importReportTexts, uploadReportImage, uploadReportInlineImage } from "../actions";

const toBlob = (v: { mime: string; data: string }) => new Blob([Uint8Array.from(atob(v.data), (c) => c.charCodeAt(0))], { type: v.mime });

/** Foto's in de teksten opslaan (nieuw id in deze omgeving) en de adressen in de teksten vervangen. */
async function uploadInline(
  inline: Record<string, { mime?: string; data?: string }>,
  texts: Record<string, unknown>,
  onStep: (n: number, total: number) => void,
): Promise<string[]> {
  const errors: string[] = [];
  const entries = Object.entries(inline).filter(([id, v]) => /^[0-9a-f-]{36}$/.test(id) && typeof v?.data === "string" && typeof v?.mime === "string");
  let i = 0;
  for (const [id, v] of entries) {
    onStep(++i, entries.length);
    try {
      const fd = new FormData();
      fd.set("image", toBlob(v as { mime: string; data: string }), `${id}.${v.mime === "image/png" ? "png" : "jpg"}`);
      const res = await uploadReportInlineImage(fd);
      if (res.error || !res.src) {
        errors.push(res.error ?? "foto in tekst niet opgeslagen");
        continue;
      }
      const from = `/co2/rapportage/afbeelding/${id}`;
      for (const [k, t] of Object.entries(texts)) if (typeof t === "string" && t.includes(from)) texts[k] = t.split(from).join(res.src);
    } catch {
      errors.push("foto in tekst niet gelezen");
    }
  }
  return errors;
}

/** Foto's uit het bestand één voor één opslaan (elk apart verzoek, i.v.m. de limiet per verzoek). */
async function uploadImages(images: Record<string, { mime?: string; data?: string }>, onStep: (n: number, total: number) => void): Promise<string[]> {
  const errors: string[] = [];
  const entries = Object.entries(images).filter(([, v]) => v && typeof v.data === "string" && typeof v.mime === "string");
  let i = 0;
  for (const [slot, v] of entries) {
    onStep(++i, entries.length);
    try {
      const bin = Uint8Array.from(atob(v.data!), (c) => c.charCodeAt(0));
      const blob = new Blob([bin], { type: v.mime });
      const name = `${slot}.${v.mime === "image/png" ? "png" : "jpg"}`;
      const { file, width, height } = await shrink(blob, slot === "signature" ? "logo" : "photo", name);
      const fd = new FormData();
      fd.set("slot", slot);
      fd.set("image", file, name);
      fd.set("width", String(width));
      fd.set("height", String(height));
      const res = await uploadReportImage(fd);
      if (res.error) errors.push(`${slot}: ${res.error}`);
    } catch {
      errors.push(`${slot}: kon de foto niet lezen`);
    }
  }
  return errors;
}

/** Tekstenbestand downloaden of inlezen (bijv. van de lokale versie naar de online versie). */
export function TextsFile() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const onFile = (file?: File) => {
    if (!file) return;
    setMsg(null);
    start(async () => {
      let data: { texts?: unknown; images?: Record<string, { mime?: string; data?: string }>; imagesOmitted?: boolean } & Record<string, unknown>;
      try {
        data = JSON.parse(await file.text());
      } catch {
        setMsg({ ok: false, text: "Dit is geen geldig tekstenbestand." });
        return;
      }
      const { images, inlineImages, imagesOmitted, ...rest } = data as typeof data & { inlineImages?: Record<string, { mime?: string; data?: string }> };
      const texts = (rest.texts && typeof rest.texts === "object" ? rest.texts : rest) as Record<string, unknown>;
      const errors =
        inlineImages && typeof inlineImages === "object"
          ? await uploadInline(inlineImages, texts, (n, t) => setStep(`Foto ${n} van ${t} in de tekst opslaan…`))
          : [];
      if (images && typeof images === "object") errors.push(...(await uploadImages(images, (n, t) => setStep(`Foto ${n} van ${t} opslaan…`))));
      setStep("Teksten opslaan…");
      const res = await importReportTexts(JSON.stringify(rest));
      setStep(null);
      if (res?.error) setMsg({ ok: false, text: res.error });
      else {
        const photos = (images ? Object.keys(images).length : 0) + (inlineImages ? Object.keys(inlineImages).length : 0) - errors.length;
        setMsg({
          ok: errors.length === 0,
          text: `Teksten ingelezen${photos ? ` met ${photos} foto('s)` : ""}. Controleer ze hieronder en in het jaarverslag.${
            imagesOmitted ? " De foto's zaten niet in het bestand (te groot); voeg ze hieronder toe." : ""
          }${errors.length ? ` Niet gelukt: ${errors.join("; ")}` : ""}`,
        });
        router.refresh();
      }
    });
  };
  return (
    <section className="card mb-6 print:hidden">
      <h2 className="mb-1">Tekstenbestand</h2>
      <p className="mb-3 text-sm text-neutral-600">
        Download de teksten als bestand (kopie, of om over te zetten naar een andere omgeving) of lees een tekstenbestand in. Onderdelen die in het bestand zijn
        ingevuld vervangen de huidige tekst; lege onderdelen in het bestand laten de huidige tekst staan.
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <a href="/co2/rapportage/teksten/bestand" className="btn-secondary">
          Teksten en foto&apos;s downloaden
        </a>
        <label className="btn-secondary cursor-pointer">
          {pending ? (step ?? "Bezig met inlezen…") : "Tekstenbestand inlezen"}
          <input
            type="file"
            accept=".json,application/json"
            className="sr-only"
            disabled={pending}
            onChange={(e) => {
              onFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}
    </section>
  );
}
