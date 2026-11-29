"use client";

import { useEffect, useRef, useState } from "react";
import { shrink } from "@/components/review/image-shrink";

type Props = {
  name: string;
  defaultValue: string;
  /** Afbeelding uploaden; geeft het adres terug (of een foutmelding). */
  onUploadImage?: (fd: FormData) => Promise<{ error?: string; src?: string }>;
  label?: string;
};

/**
 * Eenvoudige teksteditor (vet, cursief, kopje, opsommingen, link, afbeelding). De HTML gaat via een verborgen veld
 * mee met het formulier en wordt op de server opgeschoond; alleen veilige opmaak blijft over.
 */
export function RichTextEditor({ name, defaultValue, onUploadImage, label = "Tekst" }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = defaultValue;
    if (hidden.current) hidden.current.value = defaultValue;
  }, [defaultValue]);

  const sync = () => {
    if (hidden.current && ref.current)
      hidden.current.value = ref.current.innerHTML
        .replace(/\s*\bis-selected\b/g, "")
        .replace(/ class="\s*"/g, "")
        .replace(/class="\s+/g, 'class="');
  };
  const exec = (cmd: string, value?: string) => {
    ref.current?.focus();
    document.execCommand("defaultParagraphSeparator", false, "p");
    document.execCommand(cmd, false, value);
    sync();
  };
  const addLink = () => {
    const url = window.prompt("Adres van de link (https://…)", "https://");
    if (!url) return;
    if (!/^(https?:\/\/|mailto:)/i.test(url)) {
      setMessage("Een link moet beginnen met https://, http:// of mailto:");
      return;
    }
    exec("createLink", url);
  };
  const onFile = async (file: File | undefined) => {
    if (!file || !onUploadImage) return;
    setBusy(true);
    setMessage(null);
    // Grote foto's (bijv. van een telefoon) eerst verkleinen in de browser (max. 1920 px, JPEG).
    const { file: small } = await shrink(file, "photo", file.name);
    const fd = new FormData();
    fd.append("image", small, file.name);
    const r = await onUploadImage(fd);
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
    if (r.error || !r.src) {
      setMessage(r.error ?? "Uploaden mislukt.");
      return;
    }
    exec("insertImage", r.src);
  };

  // Afbeelding selecteren (klik): dan verschijnt een balk om de afbeelding te vervangen, draaien, de grootte en plaats
  // te kiezen of weg te halen. De selectierand wordt bij opslaan weggehaald.
  const selected = useRef<HTMLImageElement | null>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const [imgSel, setImgSel] = useState<{ size: string; align: string } | null>(null);
  const readSel = (img: HTMLImageElement | null) =>
    setImgSel(
      img
        ? {
            size: ["img-sm", "img-md", "img-lg"].find((c) => img.classList.contains(c)) ?? "",
            align: ["img-left", "img-center", "img-right"].find((c) => img.classList.contains(c)) ?? "",
          }
        : null,
    );
  const select = (img: HTMLImageElement | null) => {
    selected.current?.classList.remove("is-selected");
    selected.current = img;
    img?.classList.add("is-selected");
    readSel(img);
  };
  const onEditorClick = (e: React.MouseEvent<HTMLDivElement>) => select(e.target instanceof HTMLImageElement ? e.target : null);
  const current = () => {
    const img = selected.current;
    if (!img || !ref.current?.contains(img)) {
      setMessage("Klik eerst op de afbeelding.");
      return null;
    }
    setMessage(null);
    return img;
  };
  const removeImage = () => {
    const img = current();
    if (!img) return;
    const parent = img.parentElement;
    img.remove();
    select(null);
    if (parent && parent !== ref.current && parent.tagName === "P" && !parent.textContent?.trim() && !parent.querySelector("img")) parent.remove();
    sync();
  };
  /** Grootte of plaats zetten (opnieuw klikken op dezelfde keuze = terug naar automatisch). */
  const setImgClass = (group: readonly string[], cls: string) => {
    const img = current();
    if (!img) return;
    const had = img.classList.contains(cls);
    img.classList.remove(...group);
    if (!had) img.classList.add(cls);
    readSel(img);
    sync();
  };
  const upload = async (blob: Blob, name: string): Promise<string | null> => {
    if (!onUploadImage) return null;
    const fd = new FormData();
    fd.append("image", blob, name);
    const r = await onUploadImage(fd);
    if (r.error || !r.src) {
      setMessage(r.error ?? "Uploaden mislukt.");
      return null;
    }
    return r.src;
  };
  const replaceImage = async (file: File | undefined) => {
    const img = current();
    if (!img || !file) return;
    setBusy(true);
    const { file: small } = await shrink(file, "photo", file.name);
    const src = await upload(small, file.name);
    setBusy(false);
    if (replaceRef.current) replaceRef.current.value = "";
    if (src) {
      img.src = src;
      sync();
    }
  };
  const rotateImage = async () => {
    const img = current();
    if (!img) return;
    setBusy(true);
    try {
      const bitmap = await createImageBitmap(await (await fetch(img.src)).blob());
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.height;
      canvas.height = bitmap.width;
      const ctx = canvas.getContext("2d")!;
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
      const src = blob ? await upload(blob, "gedraaid.jpg") : null;
      if (src) {
        img.src = src;
        sync();
      }
    } catch {
      setMessage("Draaien is niet gelukt.");
    }
    setBusy(false);
  };

  // Tabellen: invoegen en rijen toevoegen/weghalen bij de cursor (kolombreedtes en opmaak blijven bewaard).
  const currentRow = (): HTMLTableRowElement | null => {
    const node = window.getSelection()?.anchorNode;
    const el = node instanceof Element ? node : node?.parentElement;
    const tr = el?.closest("tr");
    return tr && ref.current?.contains(tr) ? (tr as HTMLTableRowElement) : null;
  };
  const insertTable = () =>
    exec(
      "insertHTML",
      "<table><thead><tr><th>Kop</th><th>Kop</th><th>Kop</th></tr></thead><tbody><tr><td><br></td><td><br></td><td><br></td></tr></tbody></table><p><br></p>",
    );
  const addRow = () => {
    const tr = currentRow();
    if (!tr) return setMessage("Zet de cursor eerst in een tabelregel.");
    setMessage(null);
    const inHead = tr.parentElement?.tagName === "THEAD";
    const body = inHead ? (tr.closest("table")?.querySelector("tbody") ?? null) : null;
    const row = document.createElement("tr");
    for (const cell of Array.from(tr.cells)) {
      const td = document.createElement("td");
      if (cell.colSpan > 1) td.colSpan = cell.colSpan;
      td.innerHTML = "<br>";
      row.appendChild(td);
    }
    if (body) body.insertBefore(row, body.firstChild);
    else tr.after(row);
    sync();
  };
  const removeRow = () => {
    const tr = currentRow();
    if (!tr) return setMessage("Zet de cursor eerst in de tabelregel die weg moet.");
    setMessage(null);
    const table = tr.closest("table");
    tr.remove();
    if (table && !table.querySelector("tr")) table.remove();
    sync();
  };

  const Btn = ({ onClick, title, children, active }: { onClick: () => void; title: string; children: React.ReactNode; active?: boolean }) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={`inline-flex items-center gap-1 rounded border px-2 py-1 text-sm shadow-sm transition ${
        active
          ? "border-brand-red bg-brand-red text-white hover:bg-brand-red-dark"
          : "border-neutral-300 bg-white text-neutral-800 hover:border-neutral-400 hover:bg-neutral-100"
      }`}
    >
      {children}
    </button>
  );

  return (
    <div>
      <span className="label">{label}</span>
      <div className="rounded-md border border-neutral-300 bg-white focus-within:border-brand-red focus-within:ring-2 focus-within:ring-brand-red/20">
        <div className="flex flex-wrap items-center gap-1 border-b border-neutral-200 bg-neutral-50 px-1.5 py-1.5" role="toolbar" aria-label="Opmaak">
          <Btn onClick={() => exec("bold")} title="Vet">
            <strong>B</strong>
          </Btn>
          <Btn onClick={() => exec("italic")} title="Cursief">
            <em>I</em>
          </Btn>
          <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
          <Btn onClick={() => exec("formatBlock", "h3")} title="Tussenkop">
            Kop
          </Btn>
          <Btn onClick={() => exec("formatBlock", "p")} title="Gewone tekst">
            Tekst
          </Btn>
          <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
          <Btn onClick={() => exec("insertUnorderedList")} title="Opsomming">
            • Lijst
          </Btn>
          <Btn onClick={() => exec("insertOrderedList")} title="Genummerde lijst">
            1. Lijst
          </Btn>
          <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
          <Btn onClick={addLink} title="Link">
            🔗 Link
          </Btn>
          <Btn onClick={() => exec("unlink")} title="Link weghalen">
            Link weg
          </Btn>
          {onUploadImage && (
            <>
              <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
              <Btn onClick={() => fileRef.current?.click()} title="Afbeelding invoegen op de plek van de cursor">
                {busy ? "Bezig…" : "🖼 Afbeelding toevoegen"}
              </Btn>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/gif,image/webp"
                className="hidden"
                onChange={(e) => onFile(e.target.files?.[0])}
              />
            </>
          )}
          <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
          <Btn onClick={insertTable} title="Tabel invoegen">
            ▦ Tabel
          </Btn>
          <Btn onClick={addRow} title="Rij toevoegen onder de cursor">
            + rij
          </Btn>
          <Btn onClick={removeRow} title="Rij met de cursor weghalen">
            − rij
          </Btn>
          <span className="mx-1 h-5 w-px bg-neutral-300" aria-hidden />
          <Btn onClick={() => exec("undo")} title="Ongedaan maken">
            ↶ Ongedaan
          </Btn>
        </div>
        {imgSel && onUploadImage && (
          <div className="flex flex-wrap items-center gap-0.5 border-b border-neutral-200 bg-amber-50 px-1 py-1 text-sm" role="toolbar" aria-label="Afbeelding">
            <span className="px-2 text-xs font-semibold text-neutral-600">Afbeelding:</span>
            <Btn onClick={() => replaceRef.current?.click()} title="Afbeelding vervangen door een andere">
              {busy ? "Bezig…" : "Vervangen"}
            </Btn>
            <input
              ref={replaceRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => replaceImage(e.target.files?.[0])}
            />
            <Btn onClick={rotateImage} title="Kwartslag draaien">
              ↻ Draaien
            </Btn>
            <span className="mx-1 h-4 w-px bg-neutral-300" aria-hidden />
            {(
              [
                ["img-sm", "Klein"],
                ["img-md", "Middel"],
                ["img-lg", "Groot"],
              ] as const
            ).map(([c, l]) => (
              <Btn key={c} onClick={() => setImgClass(["img-sm", "img-md", "img-lg"], c)} title={`Grootte: ${l.toLowerCase()}`} active={imgSel.size === c}>
                {l}
              </Btn>
            ))}
            <span className="mx-1 h-4 w-px bg-neutral-300" aria-hidden />
            {(
              [
                ["img-left", "Links"],
                ["img-center", "Midden"],
                ["img-right", "Rechts"],
              ] as const
            ).map(([c, l]) => (
              <Btn
                key={c}
                onClick={() => setImgClass(["img-left", "img-center", "img-right"], c)}
                title={`Plaats: ${l.toLowerCase()}`}
                active={imgSel.align === c}
              >
                {l}
              </Btn>
            ))}
            <span className="mx-1 h-4 w-px bg-neutral-300" aria-hidden />
            <Btn onClick={removeImage} title="Afbeelding weghalen">
              Weghalen
            </Btn>
          </div>
        )}
        <div
          ref={ref}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={label}
          onInput={sync}
          onBlur={sync}
          onClick={onEditorClick}
          className="doc max-h-[70vh] min-h-40 overflow-y-auto px-3 py-2 outline-none"
        />
      </div>
      <input ref={hidden} type="hidden" name={name} defaultValue={defaultValue} />
      {message && <p className="mt-1 text-xs text-brand-red-dark">{message}</p>}
      <p className="mt-1 text-xs text-neutral-500">
        Afbeelding toevoegen: zet de cursor op de plek en klik op &ldquo;🖼 Afbeelding toevoegen&rdquo;. Klik daarna op de afbeelding om die te vervangen, te
        draaien, groter of kleiner te maken, te verplaatsen of weg te halen. Tabellen en afbeeldingen uit Word blijven staan; plakken uit Word of Excel kan.
        Opmaak die niet past wordt bij opslaan weggehaald.
      </p>
    </div>
  );
}
