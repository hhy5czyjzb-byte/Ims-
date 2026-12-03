import Link from "next/link";
import type { ReactNode } from "react";
import { quarterLabel, timelineSegments, type SegmentKind, type TimelinePoint } from "@/lib/audit-program";
import { richToPlain } from "@/lib/rich-text";

export type TimelinePointView = TimelinePoint & { label: string; title: string; href?: string };
export type TimelineRow = {
  id: string;
  name: string;
  group: string | null;
  meta: string;
  /** Tweede regel onder de naam, bijv. de onderdelen/locaties die de audit afdekt. */
  detail?: string | null;
  focus: string | null;
  months: number | null;
  points: TimelinePointView[];
  status: ReactNode;
};

const SEGMENT_STYLE: Record<SegmentKind, { className: string; style?: React.CSSProperties; label: string }> = {
  covered: { className: "bg-[#3fa34d]", label: "afgedekt" },
  expiring: { className: "bg-[#f2c12e]", label: "verloopt binnenkort (inplannen)" },
  overdue: { className: "bg-[#e30613]", label: "te laat" },
  open: {
    className: "border border-[#e30613]/50",
    style: { backgroundImage: "repeating-linear-gradient(45deg, rgba(227,6,19,.22) 0 3px, transparent 3px 7px)" },
    label: "nog niet afgedekt",
  },
};

/**
 * Dekkingsbalk per onderdeel (balkenplanning): groen = afgedekt na een audit tot de frequentie verloopt, geel = laatste
 * twee kwartalen, rood = te laat, gestreept = vanaf nu nog niet afgedekt; bolletjes = audits (afgerond, gepland) en
 * projecties; verticale lijn = vandaag. Servercomponent zonder bibliotheek; vakjes zijn klikbaar voor QHSE (`cellHref`).
 */
export function ProgramTimeline({
  rows,
  from,
  quarters,
  now,
  todayPos,
  cellHref,
  itemHref,
  itemActions,
  groupActions,
  firstColumn = "Onderdeel",
}: {
  rows: TimelineRow[];
  firstColumn?: string;
  from: number; // kwartaal-index van het eerste kwartaal
  quarters: number;
  now: number;
  todayPos: number; // 0..1 positie van vandaag in het venster
  cellHref?: (itemId: string, at: number) => string;
  /** Link achter de naam (onderdeel aanpassen), alleen voor QHSE. */
  itemHref?: (itemId: string) => string;
  itemActions?: (row: TimelineRow) => ReactNode;
  groupActions?: (group: string, rows: TimelineRow[]) => ReactNode;
}) {
  const years = Array.from({ length: Math.ceil(quarters / 4) }, (_, i) => Math.floor(from / 4) + i);
  const pct = (i: number) => `${((i - from) / quarters) * 100}%`;
  const width = (n: number) => `${(n / quarters) * 100}%`;
  const groups: { group: string | null; rows: TimelineRow[] }[] = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.group === r.group) last.rows.push(r);
    else groups.push({ group: r.group, rows: [r] });
  }
  const grid = "grid grid-cols-[minmax(11rem,15rem)_minmax(28rem,1fr)_minmax(10rem,13rem)] items-center gap-x-3";
  const QuarterLines = () => (
    <>
      {Array.from({ length: quarters + 1 }, (_, k) => (
        <span
          key={k}
          aria-hidden
          className={`absolute inset-y-0 ${k % 4 === 0 ? "border-l border-neutral-300" : "border-l border-dashed border-neutral-200"}`}
          style={{ left: width(k) }}
        />
      ))}
      <span aria-hidden className="absolute inset-y-0 z-10 w-0.5 bg-neutral-900/70" style={{ left: `${todayPos * 100}%` }} />
    </>
  );

  return (
    <div className="overflow-x-auto">
      <div className="min-w-[56rem] text-sm">
        <div className={`${grid} sticky top-0 z-20 border-b border-neutral-200 bg-white pb-1`}>
          <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{firstColumn}</div>
          <div className="relative h-9">
            {years.map((y, i) => (
              <span key={y} className="absolute top-0 text-xs font-semibold text-neutral-700" style={{ left: width(i * 4), width: width(4) }}>
                <span className="block text-center">{y}</span>
                <span className="mt-0.5 grid grid-cols-4 text-center text-[10px] font-normal text-neutral-500">
                  {[1, 2, 3, 4].map((q) => (
                    <span key={q} className={from + i * 4 + q - 1 === now ? "rounded bg-amber-100 font-semibold text-amber-900" : ""}>
                      Q{q}
                    </span>
                  ))}
                </span>
              </span>
            ))}
          </div>
          <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">Volgende audit</div>
        </div>

        {groups.map((g, gi) => (
          <div key={gi}>
            {g.group && (
              <div className="mt-2 flex flex-wrap items-center gap-2 rounded bg-brand-grey-light/60 px-2 py-1 text-xs font-semibold text-neutral-800">
                <span>{g.group}</span>
                {groupActions?.(g.group, g.rows)}
              </div>
            )}
            {g.rows.map((r) => {
              const segs = timelineSegments(r.months, r.points, now, from, from + quarters);
              const shown = r.points.filter((p) => p.at >= from && p.at < from + quarters);
              return (
                <div key={r.id} className={`${grid} border-b border-neutral-100 py-1.5`}>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1">
                      {itemHref ? (
                        <Link
                          href={itemHref(r.id)}
                          className="truncate font-medium text-neutral-900"
                          title={`${r.name} aanpassen${r.focus ? `\n${richToPlain(r.focus)}` : ""}`}
                        >
                          {r.name} <span className="text-xs text-neutral-400 print:hidden">✎</span>
                        </Link>
                      ) : (
                        <span className="truncate font-medium" title={r.focus ? `${r.name}\n${richToPlain(r.focus)}` : r.name}>
                          {r.name}
                        </span>
                      )}
                      {itemActions?.(r)}
                    </div>
                    <div className="truncate text-xs text-neutral-500">{r.meta}</div>
                    {r.detail && (
                      <div className="truncate text-xs text-neutral-400" title={r.detail}>
                        {r.detail}
                      </div>
                    )}
                  </div>
                  <div className="relative h-9">
                    <QuarterLines />
                    {cellHref &&
                      Array.from({ length: quarters }, (_, k) => (
                        <Link
                          key={k}
                          href={cellHref(r.id, from + k)}
                          className="absolute inset-y-0 z-0 rounded hover:bg-neutral-100/80 print:hidden"
                          style={{ left: width(k), width: width(1) }}
                          title={`${r.name} · ${quarterLabel({ year: Math.floor((from + k) / 4), quarter: ((from + k) % 4) + 1 })}: inplannen, projectie of koppelen`}
                          aria-label={`${r.name} ${quarterLabel({ year: Math.floor((from + k) / 4), quarter: ((from + k) % 4) + 1 })}`}
                        />
                      ))}
                    {segs.map((s, k) => (
                      <span
                        key={k}
                        title={SEGMENT_STYLE[s.kind].label}
                        className={`pointer-events-none absolute top-1/2 h-2.5 -translate-y-1/2 rounded-[4px] ${SEGMENT_STYLE[s.kind].className}`}
                        style={{ left: `calc(${pct(s.start)} + 1px)`, width: `calc(${width(s.end - s.start)} - 2px)`, ...SEGMENT_STYLE[s.kind].style }}
                      />
                    ))}
                    {shown.map((p, k) => {
                      const dot =
                        p.kind === "done"
                          ? "h-3.5 w-3.5 bg-[#3fa34d] ring-2 ring-white border border-green-900/40"
                          : p.kind === "planned"
                            ? "h-3.5 w-3.5 bg-white border-2 border-[#257de0] ring-2 ring-white"
                            : p.kind === "basis"
                              ? "h-3 w-3 bg-[#3fa34d]/60 ring-2 ring-white border border-dashed border-green-900/60"
                              : "h-4 w-4 bg-white border-2 border-dashed border-neutral-600 ring-2 ring-white";
                      const sameQ = shown.filter((o) => o.at === p.at);
                      const offset = (sameQ.indexOf(p) - (sameQ.length - 1) / 2) * 9;
                      const style = { left: `calc(${pct(p.at + 0.5)} + ${offset}px)` };
                      const cls = `absolute top-1/2 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full ${dot}`;
                      return p.href ? (
                        <Link key={k} href={p.href} title={p.title} aria-label={p.title} className={cls} style={style} />
                      ) : (
                        <span key={k} title={p.title} className={`pointer-events-none ${cls}`} style={style} />
                      );
                    })}
                  </div>
                  <div>{r.status}</div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export function TimelineLegend({ basis = false }: { basis?: boolean }) {
  const item = (swatch: ReactNode, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      {swatch}
      {label}
    </span>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-neutral-700">
      {item(<span className="h-2.5 w-6 rounded-full bg-[#3fa34d]" />, "afgedekt")}
      {item(<span className="h-2.5 w-6 rounded-full bg-[#f2c12e]" />, "verloopt binnenkort")}
      {item(<span className="h-2.5 w-6 rounded-full bg-[#e30613]" />, "te laat")}
      {item(<span className="h-2.5 w-6 rounded-full border border-[#e30613]/50" style={SEGMENT_STYLE.open.style} />, "nog niet afgedekt")}
      {item(<span className="h-3 w-3 rounded-full border border-green-900/40 bg-[#3fa34d]" />, "audit afgerond")}
      {basis &&
        item(
          <span className="h-3 w-3 rounded-full border border-dashed border-green-900/60 bg-[#3fa34d]/60" />,
          "basis: laatste audit van het onderdeel dat het langst geleden is",
        )}
      {item(<span className="h-3 w-3 rounded-full border-2 border-[#257de0] bg-white" />, "audit gepland")}
      {item(<span className="h-3.5 w-3.5 rounded-full border-2 border-dashed border-neutral-600 bg-white" />, "gepland (P), nog zonder audit")}
      {item(<span className="h-3 w-0.5 bg-neutral-900/70" />, "vandaag")}
    </div>
  );
}
