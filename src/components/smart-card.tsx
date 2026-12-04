import Link from "next/link";
import type { ReactNode } from "react";
import { SMART_LETTERS, smartCheck, type SmartKey } from "@/lib/objectives";
import { formatDate } from "@/lib/format";
import { RichText } from "@/components/rich-text";

/** Wat de SMART-weergave van een doelstelling nodig heeft. */
export type SmartObjective = {
  id: string;
  code?: string;
  title: string;
  description: string | null;
  indicator: string | null;
  baselineText: string | null;
  targetText: string | null;
  baselineValue: { toString(): string } | number | null;
  targetValue: { toString(): string } | number | null;
  unit: string | null;
  ownerId: string | null;
  ownerText: string | null;
  owner: { name: string } | null;
  acceptance: string | null;
  feasibility: string | null;
  startDate: Date | null;
  deadline: Date | null;
  termText: string | null;
  reviewIntervalMonths: number;
};

const QUESTION: Record<SmartKey, string> = {
  S: "Wat willen we precies bereiken, waarom, en wie is eigenaar?",
  M: "Hoe meten we het: indicator, nulmeting en streefwaarde",
  A: "Is er draagvlak: met wie is het afgestemd en wie heeft het aanvaard?",
  R: "Waarom is het haalbaar: middelen en aanpak",
  T: "Wanneer moet het klaar zijn en hoe vaak kijken we?",
};

const num = (v: SmartObjective["baselineValue"], unit: string | null) =>
  v === null || v === undefined ? null : `${Number(v).toLocaleString("nl-NL", { maximumFractionDigits: 2 })}${unit ? ` ${unit}` : ""}`;

function Missing() {
  return <span className="text-amber-800 italic">nog invullen</span>;
}

/** De inhoud per letter; gedeeld door het SMART-blok en het SMART-overzicht. */
function letterContent(o: SmartObjective, compact = false): Record<SmartKey, ReactNode> {
  const baseline = o.baselineText || num(o.baselineValue, o.unit);
  const target = o.targetText || num(o.targetValue, o.unit);
  const owner = o.owner?.name ?? o.ownerText;
  const term = o.deadline ? formatDate(o.deadline) : o.termText;
  return {
    S: (
      <>
        {!compact && <div className="font-medium">{o.title}</div>}
        {o.description ? <RichText as="div" text={o.description} /> : <Missing />}
        <div className="mt-1 text-neutral-700">
          <span className="text-neutral-500">Eigenaar:</span> {owner ? <span className="font-medium text-neutral-900">{owner}</span> : <Missing />}
        </div>
      </>
    ),
    M: (
      <>
        <div>{o.indicator || <Missing />}</div>
        <div className="mt-1 text-neutral-700">
          <span className="text-neutral-500">Nulmeting:</span> {baseline || "—"}
          <br />
          <span className="text-neutral-500">Streefwaarde:</span> {target ? <span className="font-medium text-neutral-900">{target}</span> : <Missing />}
        </div>
      </>
    ),
    A: o.acceptance ? <div>{o.acceptance}</div> : <Missing />,
    R: o.feasibility ? <RichText as="div" text={o.feasibility} /> : <Missing />,
    T: (
      <>
        <div className="font-medium">{term || <Missing />}</div>
        <div className="mt-1 text-neutral-700">
          {o.startDate && <>Vanaf {formatDate(o.startDate)} · </>}
          beoordelen elke {o.reviewIntervalMonths} maand{o.reviewIntervalMonths === 1 ? "" : "en"}
        </div>
      </>
    ),
  };
}

function Letter({ k, ok, size = "lg" }: { k: SmartKey; ok: boolean; size?: "lg" | "sm" }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-md font-bold ${size === "lg" ? "size-10 text-xl" : "size-6 text-xs"} ${ok ? "bg-green-600 text-white" : "border-2 border-dashed border-amber-500 text-amber-700"}`}
      aria-label={`${k}: ${ok ? "ingevuld" : "ontbreekt"}`}
    >
      {k}
    </span>
  );
}

/** SMART-blok op de pagina van een doelstelling: per letter de vraag en wat er is vastgelegd. */
export function SmartCard({ o }: { o: SmartObjective }) {
  const check = smartCheck(o);
  const content = letterContent(o);
  return (
    <section className="card" aria-labelledby="smart-titel">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="smart-titel">SMART</h2>
        <span className={`text-sm font-semibold ${check.ok ? "text-green-700" : "text-amber-800"}`}>
          {check.ok ? "✓ Alle vijf ingevuld" : `${5 - check.missing.length} van 5 ingevuld`}
        </span>
      </div>
      <ol className="divide-y divide-neutral-100">
        {SMART_LETTERS.map((l) => (
          <li key={l.key} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <Letter k={l.key} ok={check.letters[l.key]} />
            <div className="min-w-0 flex-1 text-sm">
              <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">
                {l.label} <span className="font-normal normal-case">— {QUESTION[l.key]}</span>
              </div>
              <div className="mt-1">{content[l.key]}</div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** SMART-overzicht van alle doelstellingen in één tabel (zoals de dia in de directiebeoordeling). */
export function SmartTable({ items }: { items: SmartObjective[] }) {
  return (
    <div className="card overflow-x-auto p-0">
      <table className="table align-top" data-export-name="SMART-overzicht">
        <thead>
          <tr>
            <th style={{ ["--pw" as string]: "16%" }}>Doelstelling</th>
            {SMART_LETTERS.map((l) => (
              <th key={l.key}>
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-flex size-5 items-center justify-center rounded bg-brand-red text-[11px] font-bold text-white">{l.key}</span>
                  {l.label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((o) => {
            const check = smartCheck(o);
            const content = letterContent(o, true);
            return (
              <tr key={o.id} className="align-top">
                <td className="min-w-40">
                  {o.code && <div className="font-mono text-xs text-neutral-500">{o.code}</div>}
                  <Link href={`/doelstellingen/${o.id}`} className="font-medium">
                    {o.title}
                  </Link>
                  <div className="mt-1 flex gap-0.5 print:hidden">
                    {SMART_LETTERS.map((l) => (
                      <Letter key={l.key} k={l.key} ok={check.letters[l.key]} size="sm" />
                    ))}
                  </div>
                </td>
                {SMART_LETTERS.map((l) => (
                  <td key={l.key} className={`min-w-48 text-xs ${check.letters[l.key] ? "" : "bg-amber-50"}`}>
                    {content[l.key]}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
