"use client";

import { useState } from "react";
import { parseRelationMatrix, pastedRows, type MatrixCell, type ParsedRelationMatrix } from "@/lib/relation-matrix";
import { importRelationMatrix } from "./actions";

type Norm = { id: string; code: string; name: string };

/** Voorstel voor de norm uit de tekst linksboven ("SVMS-007 (slopen)" → SVMS-007). */
function guessNorm(hint: string | null, norms: Norm[]): string {
  const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  const h = key(hint ?? "");
  if (!h) return "";
  return norms.find((n) => h.startsWith(key(n.code)) || h.includes(key(n.code)))?.id ?? "";
}

/**
 * Relatiematrix uit Excel (bestand of geplakt) in de browser lezen, voorbeeld tonen en inlezen. Alleen paragrafen,
 * documentnamen en kruisjes gaan naar het IMS.
 */
export function RelationImport({ norms, defaultNormId, hasLayout }: { norms: Norm[]; defaultNormId: string; hasLayout: boolean }) {
  const [parsed, setParsed] = useState<ParsedRelationMatrix | null>(null);
  const [sheets, setSheets] = useState<{ sheet: string; data: MatrixCell[][] }[]>([]);
  const [normId, setNormId] = useState(defaultNormId);
  const [replace, setReplace] = useState(false);
  const [layout, setLayout] = useState(!hasLayout);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState("");
  const [chapters, setChapters] = useState(true);
  const [rows, setRows] = useState<MatrixCell[][] | null>(null);

  function showRows(next: MatrixCell[][], withChapters = chapters) {
    setRows(next);
    const r = parseRelationMatrix(next, { chapters: withChapters });
    if ("error" in r) {
      setParsed(null);
      setError(r.error);
      return;
    }
    setError(null);
    setParsed(r);
    const guess = guessNorm(r.normHint, norms);
    if (guess) setNormId(guess);
  }

  async function onFile(f: File | undefined) {
    setError(null);
    setParsed(null);
    setSheets([]);
    if (!f) return;
    setBusy(true);
    try {
      const { default: readXlsxFile } = await import("read-excel-file/browser");
      const all = (await readXlsxFile(f)) as unknown as { sheet: string; data: MatrixCell[][] }[];
      setSheets(all);
      showRows(all[0]?.data ?? []);
    } catch {
      setError("Dit bestand kon niet worden gelezen. Is het een .xlsx-bestand?");
    } finally {
      setBusy(false);
    }
  }

  async function run() {
    if (!parsed || !normId) return;
    setBusy(true);
    setError(null);
    const r = await importRelationMatrix({
      normId,
      replace,
      layout,
      requirements: parsed.requirements,
      columns: parsed.columns,
      links: parsed.links,
      hasNaColumn: parsed.hasNaColumn,
      notApplicable: parsed.notApplicable,
    });
    setBusy(false);
    if (r?.error) setError(r.error);
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="label">Excel-bestand (.xlsx)</span>
          <input type="file" accept=".xlsx" disabled={busy} onChange={(e) => onFile(e.target.files?.[0])} className="block text-sm" />
        </label>
        {sheets.length > 1 && (
          <label className="block">
            <span className="label">Tabblad</span>
            <select className="input" onChange={(e) => showRows(sheets[Number(e.target.value)].data)}>
              {sheets.map((s, i) => (
                <option key={s.sheet} value={i}>
                  {s.sheet}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <details>
        <summary className="cursor-pointer text-neutral-600">Of plakken uit Excel</summary>
        <textarea
          value={paste}
          onChange={(e) => setPaste(e.target.value)}
          rows={5}
          className="input mt-2 font-mono text-xs"
          placeholder="Kopieer de hele matrix inclusief kopregel(s)"
        />
        <button type="button" className="btn-secondary mt-2" disabled={!paste.trim()} onClick={() => showRows(pastedRows(paste))}>
          Bekijken
        </button>
      </details>
      <p className="text-xs text-neutral-500">
        Opbouw zoals de relatietabellen in het handboek: bovenaan de hoofdstukken en documenten van het handboek (vanaf de derde kolom, met een regel nummers
        eronder), links paragraaf en titel, en een x waar een document de paragraaf afdekt. Een kolom Niet van toepassing wordt overgenomen. Het bestand wordt
        in je browser gelezen.
      </p>
      {busy && <p className="text-neutral-600">Bezig…</p>}
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-brand-red-dark">
          {error}
        </p>
      )}
      {parsed && (
        <div className="space-y-2 rounded-md border border-neutral-200 bg-neutral-50 p-3">
          <p>
            <b>{parsed.requirements.length}</b> paragrafen, <b>{parsed.columns.filter((c) => c.kind === "chapter").length}</b> hoofdstukken en{" "}
            <b>{parsed.columns.filter((c) => c.kind === "document").length}</b> documenten van het handboek, <b>{parsed.links.length}</b> kruisjes
            {parsed.notApplicable.length > 0 && (
              <>
                {" "}
                en <b>{parsed.notApplicable.length}</b> keer niet van toepassing
              </>
            )}{" "}
            gevonden{parsed.normHint ? ` (linksboven: "${parsed.normHint}")` : ""}.
          </p>
          {parsed.warnings.map((w) => (
            <p key={w} className="text-amber-800">
              ⚠ {w}
            </p>
          ))}
          <label className="block max-w-sm">
            <span className="label">Voor norm</span>
            <select value={normId} onChange={(e) => setNormId(e.target.value)} className="input" required>
              <option value="">Kies een norm…</option>
              {norms.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.code} — {n.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={chapters}
              onChange={(e) => {
                setChapters(e.target.checked);
                if (rows) showRows(rows, e.target.checked);
              }}
              className="mt-1"
            />
            <span>
              Kolommen met een nummer van twee delen (1.2, B.4) zonder kruisjes als hoofdstuk van het handboek herkennen (uit = elke kolom is een document)
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={layout} onChange={(e) => setLayout(e.target.checked)} className="mt-1" />
            <span>
              Handboekindeling (hoofdstukken en volgorde van de kolommen) overnemen uit dit bestand
              {hasLayout ? " — de huidige indeling wordt dan aangepast" : ""}
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="mt-1" />
            <span>Koppelingen van deze documenten met deze norm die niet in het bestand staan weghalen (anders wordt alleen toegevoegd)</span>
          </label>
          <p className="text-xs text-neutral-500">
            Ontbrekende paragrafen worden normeisen bij de norm; bestaande blijven zoals ze zijn. Alle kolommen worden overgenomen, ook zonder kruisje.
            Documenten die nog niet in Documentbeheer staan worden toegevoegd zonder link (vul de SharePoint-link later aan bij het document).
          </p>
          <button type="button" className="btn-primary" disabled={busy || !normId} onClick={run}>
            Inlezen
          </button>
        </div>
      )}
    </div>
  );
}
