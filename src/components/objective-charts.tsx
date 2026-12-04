import Link from "next/link";
import type { ObjectiveCategory, ObjectiveStatus } from "@prisma/client";
import { OBJECTIVE_CATEGORY_LABEL, OBJECTIVE_STATUS_LABEL } from "@/lib/labels";
import { STATUS_COLOR, STATUS_ORDER, objectiveDisplayCode } from "@/lib/objectives";
import { STATUS_ICON, visualProgress, elapsedPct, positionPct, quarterTicks, scheduleZone, timelineRange } from "@/lib/objective-visual";
import { formatDate } from "@/lib/format";

/** Wat de grafieken van een doelstelling nodig hebben (alles al berekend op de server). */
export type ObjectiveVisual = {
  id: string;
  code: string;
  title: string;
  category: ObjectiveCategory;
  status: ObjectiveStatus;
  progress: number | null;
  start: Date | null;
  deadline: Date | null;
  termText: string | null;
  owner: string | null;
};

/** Van een doelstelling uit de database (met eigenaar en laatste beoordeling) naar de gegevens voor de grafieken. */
export function objectiveVisual(o: {
  id: string;
  number: number;
  externalRef: string | null;
  title: string;
  category: ObjectiveCategory;
  status: ObjectiveStatus;
  baselineValue: Num;
  targetValue: Num;
  currentValue: Num;
  startDate: Date | null;
  createdAt: Date;
  deadline: Date | null;
  termText: string | null;
  ownerText: string | null;
  owner: { name: string } | null;
  reviews: { progressPct: number | null }[];
}): ObjectiveVisual {
  return {
    id: o.id,
    code: objectiveDisplayCode(o),
    title: o.title,
    category: o.category,
    status: o.status,
    progress: visualProgress(o, o.reviews[0]?.progressPct),
    start: o.startDate ?? o.createdAt,
    deadline: o.deadline,
    termText: o.termText,
    owner: o.owner?.name ?? o.ownerText,
  };
}
type Num = { toString(): string } | number | null;

const CATEGORY_ORDER = Object.keys(OBJECTIVE_CATEGORY_LABEL) as ObjectiveCategory[];

function byCategory(items: ObjectiveVisual[]) {
  return CATEGORY_ORDER.map((c) => ({ category: c, items: items.filter((i) => i.category === c) })).filter((g) => g.items.length);
}

function Tip({ o, extra, start }: { o: ObjectiveVisual; extra?: string; start?: boolean }) {
  return (
    <span
      className={`pointer-events-none absolute bottom-full z-20 mb-1 hidden w-60 rounded ${start ? "left-0" : "left-1/2 -translate-x-1/2"} bg-neutral-900 px-2 py-1.5 text-left text-xs leading-snug text-white shadow group-focus-within:block group-hover:block`}
    >
      <span className="block font-semibold">
        {o.code} · {o.title}
      </span>
      <span className="block">
        {STATUS_ICON[o.status]} {OBJECTIVE_STATUS_LABEL[o.status]}
        {o.progress !== null && ` · voortgang ${o.progress}%`}
      </span>
      <span className="block text-neutral-300">
        {o.deadline ? `Deadline ${formatDate(o.deadline)}` : (o.termText ?? "Geen termijn")}
        {o.owner && ` · ${o.owner}`}
      </span>
      {extra && <span className="block text-neutral-300">{extra}</span>}
    </span>
  );
}

function StatusLegend({ items }: { items: ObjectiveVisual[] }) {
  const used = STATUS_ORDER.filter((s) => items.some((i) => i.status === s));
  return (
    <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-700">
      {used.map((s) => (
        <li key={s} className="inline-flex items-center gap-1.5">
          <span
            className="inline-flex size-4 items-center justify-center rounded-full text-[10px] leading-none font-bold text-white"
            style={{ background: STATUS_COLOR[s] }}
            aria-hidden
          >
            {STATUS_ICON[s]}
          </span>
          {OBJECTIVE_STATUS_LABEL[s]} ({items.filter((i) => i.status === s).length})
        </li>
      ))}
    </ul>
  );
}

/** Eén voortgangsring: boog = voortgang in de statuskleur, symbool rechtsboven, percentage in het midden. */
function Ring({ o, small }: { o: ObjectiveVisual; small?: boolean }) {
  const r = 24;
  const c = 2 * Math.PI * r;
  const color = STATUS_COLOR[o.status];
  const known = o.progress !== null;
  const arc = known ? (Math.max(0, Math.min(100, o.progress!)) / 100) * c : 0;
  return (
    <span className={`relative inline-block ${small ? "size-11" : "size-16"}`}>
      <svg viewBox="0 0 64 64" className={`${small ? "size-11" : "size-16"} -rotate-90`} aria-hidden>
        <circle cx="32" cy="32" r={r} fill="none" stroke="#e5e5e5" strokeWidth="7" strokeDasharray={known ? undefined : "3 4"} />
        {arc > 0 && <circle cx="32" cy="32" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${arc} ${c}`} />}
      </svg>
      <span className={`absolute inset-0 flex items-center justify-center font-semibold text-neutral-800 tabular-nums ${small ? "text-[9px]" : "text-xs"}`}>
        {known ? `${o.progress}%` : "—"}
      </span>
      <span
        className={`absolute -top-0.5 -right-0.5 inline-flex items-center justify-center rounded-full leading-none font-bold text-white ring-2 ring-white ${small ? "size-4 text-[9px]" : "size-5 text-[11px]"}`}
        style={{ background: color }}
        aria-hidden
      >
        {STATUS_ICON[o.status]}
      </span>
    </span>
  );
}

/**
 * Doelenmuur: per categorie een rij voortgangsringen. De ring vult zich met de voortgang (getallen of de handmatige
 * voortgang uit de beoordeling) in de kleur van de status; een gestippelde ring = nog geen voortgang bekend.
 */
export function ObjectiveWall({ items }: { items: ObjectiveVisual[] }) {
  if (!items.length) return <p className="text-sm text-neutral-500">Nog geen doelstellingen.</p>;
  return (
    <div>
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        {byCategory(items).map((g) => (
          <div key={g.category} className="min-w-0">
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-neutral-500 uppercase">
              {OBJECTIVE_CATEGORY_LABEL[g.category]} <span className="font-normal">({g.items.length})</span>
            </h3>
            <ul className="flex flex-wrap gap-x-1 gap-y-3">
              {g.items.map((o) => (
                <li key={o.id} className="group relative w-28">
                  <Link
                    href={`/doelstellingen/${o.id}`}
                    className="flex flex-col items-center gap-1 rounded-md p-1 text-center text-inherit no-underline hover:bg-neutral-50 hover:no-underline"
                    aria-label={`${o.code} ${o.title}: ${OBJECTIVE_STATUS_LABEL[o.status]}${o.progress !== null ? `, voortgang ${o.progress}%` : ""}`}
                  >
                    <Ring o={o} />
                    <span className="font-mono text-[10px] text-neutral-500">{o.code}</span>
                    <span className="line-clamp-2 text-xs leading-tight text-neutral-800">{o.title}</span>
                  </Link>
                  <Tip o={o} start />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <StatusLegend items={items} />
    </div>
  );
}

/** Compacte strook ringen (dashboard): één kleine ring per doelstelling, details bij aanwijzen. */
export function ObjectiveRingStrip({ items }: { items: ObjectiveVisual[] }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((o) => (
        <li key={o.id} className="group relative">
          <Link
            href={`/doelstellingen/${o.id}`}
            className="block rounded-full no-underline"
            aria-label={`${o.code} ${o.title}: ${OBJECTIVE_STATUS_LABEL[o.status]}${o.progress !== null ? `, voortgang ${o.progress}%` : ""}`}
          >
            <Ring o={o} small />
          </Link>
          <Tip o={o} start />
        </li>
      ))}
    </ul>
  );
}

/**
 * Routekaart: per doelstelling een balk van start tot deadline, gevuld met de voortgang (statuskleur), ◆ = deadline,
 * rode lijn = vandaag. Doorlopende doelstellingen (zonder deadline, bijv. "per kwartaal") lopen gestippeld door.
 */
export function ObjectiveRoadmap({ items, now = new Date() }: { items: ObjectiveVisual[]; now?: Date }) {
  if (!items.length) return <p className="text-sm text-neutral-500">Nog geen doelstellingen.</p>;
  const range = timelineRange(
    items.map((i) => ({ start: i.start, deadline: i.deadline })),
    now,
  );
  const ticks = quarterTicks(range);
  const years = [...new Set(ticks.map((t) => t.year))];
  const today = positionPct(now, range);
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[40rem]">
        <div className="grid grid-cols-[minmax(0,16rem)_1fr] gap-x-3">
          <div />
          <div className="pr-10">
            <div className="relative h-9 text-[11px] text-neutral-500">
              {years.map((y) => {
                const left = positionPct(new Date(Date.UTC(y, 0, 1)), range);
                const width = positionPct(new Date(Date.UTC(y + 1, 0, 1)), range) - left;
                return (
                  <span
                    key={y}
                    className="absolute top-0 border-l border-neutral-300 pl-1 font-semibold text-neutral-700"
                    style={{ left: `${left}%`, width: `${width}%` }}
                  >
                    {y}
                  </span>
                );
              })}
              {ticks.map((t) => (
                <span key={`${t.year}-${t.quarter}`} className="absolute top-4 pl-1" style={{ left: `${t.left}%`, width: `${t.width}%` }}>
                  K{t.quarter}
                </span>
              ))}
            </div>
          </div>
        </div>
        {byCategory(items).map((g) => (
          <div key={g.category} className="mt-2">
            <div className="text-xs font-semibold tracking-wide text-neutral-500 uppercase">{OBJECTIVE_CATEGORY_LABEL[g.category]}</div>
            {g.items.map((o) => {
              const start = o.start ?? range.from;
              const left = positionPct(start, range);
              const right = o.deadline ? positionPct(o.deadline, range) : 100;
              const width = Math.max(1.5, right - left);
              const color = STATUS_COLOR[o.status];
              const elapsed = elapsedPct(o.start, o.deadline, now);
              return (
                <div key={o.id} className="group relative grid grid-cols-[minmax(0,16rem)_1fr] items-center gap-x-3 py-1">
                  <Link href={`/doelstellingen/${o.id}`} className="truncate text-xs text-neutral-800 no-underline hover:underline" title={o.title}>
                    <span className="font-mono text-[10px] text-neutral-500">{o.code}</span> {o.title}
                  </Link>
                  <div className="pr-10">
                    <div className="relative h-5">
                      {ticks.map((t) => (
                        <span
                          key={`${t.year}-${t.quarter}`}
                          className={`absolute inset-y-0 border-l ${t.quarter === 1 ? "border-neutral-300" : "border-neutral-100"}`}
                          style={{ left: `${t.left}%` }}
                        />
                      ))}
                      <span className="absolute -inset-y-1 w-0.5 -translate-x-1/2 bg-brand-red/70" style={{ left: `${today}%` }} aria-hidden />
                      <span
                        className={`absolute top-1/2 h-3.5 -translate-y-1/2 overflow-hidden rounded-[4px] ${o.deadline ? "" : "border border-dashed border-neutral-400"}`}
                        style={{ left: `${left}%`, width: `${width}%`, background: o.deadline ? `${color}33` : "transparent" }}
                      >
                        {o.progress !== null && <span className="block h-full rounded-[4px]" style={{ width: `${o.progress}%`, background: color }} />}
                      </span>
                      {o.deadline && (
                        <span
                          className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ring-2 ring-white"
                          style={{ left: `${right}%`, background: color }}
                          aria-hidden
                        />
                      )}
                      <span className="absolute top-1/2 -translate-y-1/2 pl-1.5 text-[10px] whitespace-nowrap text-neutral-600" style={{ left: `${right}%` }}>
                        {STATUS_ICON[o.status]} {o.progress !== null ? `${o.progress}%` : ""}
                      </span>
                    </div>
                  </div>
                  <Tip o={o} extra={elapsed !== null ? `Verstreken tijd ${elapsed}%` : undefined} />
                </div>
              );
            })}
          </div>
        ))}
        <div className="pointer-events-none relative -mt-1 grid grid-cols-[minmax(0,16rem)_1fr] gap-x-3">
          <div />
          <div className="pr-10">
            <div className="relative h-4 text-[10px] font-semibold text-brand-red">
              <span className="absolute -translate-x-1/2" style={{ left: `${today}%` }}>
                vandaag
              </span>
            </div>
          </div>
        </div>
      </div>
      <StatusLegend items={items} />
      <p className="mt-1 text-xs text-neutral-500">Balk = looptijd, gevuld = voortgang, ◆ = deadline. Gestippeld = doorlopend (zonder einddatum).</p>
    </div>
  );
}

/**
 * Op-koers-meter: verstreken tijd (x) tegen voortgang (y). Boven de diagonaal = voor op schema; de vlakken volgen de
 * grenzen van het statusvoorstel (tot 10 en tot 30 procentpunt achter). Punten in de statuskleur met symbool in de tooltip.
 */
export function OnTrackMeter({ items, now = new Date() }: { items: ObjectiveVisual[]; now?: Date }) {
  const points = items
    .map((o) => ({ o, x: elapsedPct(o.start, o.deadline, now), y: o.progress }))
    .filter((p): p is { o: ObjectiveVisual; x: number; y: number } => p.x !== null && p.y !== null);
  const W = 300;
  const H = 220;
  const pad = { l: 34, r: 10, t: 10, b: 30 };
  const px = (x: number) => pad.l + (x / 100) * (W - pad.l - pad.r);
  const py = (y: number) => H - pad.b - (y / 100) * (H - pad.t - pad.b);
  const poly = (pts: [number, number][]) => pts.map(([x, y]) => `${px(x)},${py(y)}`).join(" ");
  const missing = items.length - points.length;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full max-w-md" role="img" aria-label="Voortgang tegen verstreken tijd per doelstelling">
        {/* vlakken: op schema (groen), aandacht (oranje), achter (rood) */}
        <polygon
          points={poly([
            [0, 0],
            [10, 0],
            [100, 90],
            [100, 100],
            [0, 100],
          ])}
          fill={STATUS_COLOR.ON_TRACK}
          opacity="0.12"
        />
        <polygon
          points={poly([
            [10, 0],
            [30, 0],
            [100, 70],
            [100, 90],
          ])}
          fill={STATUS_COLOR.AT_RISK}
          opacity="0.16"
        />
        <polygon
          points={poly([
            [30, 0],
            [100, 0],
            [100, 70],
          ])}
          fill={STATUS_COLOR.OFF_TRACK}
          opacity="0.12"
        />
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={px(0)} x2={px(100)} y1={py(v)} y2={py(v)} stroke="#e5e5e5" strokeWidth="1" />
            <text x={pad.l - 4} y={py(v) + 3} textAnchor="end" fontSize="9" fill="#525252">
              {v}%
            </text>
            <text x={px(v)} y={H - pad.b + 12} textAnchor="middle" fontSize="9" fill="#525252">
              {v}%
            </text>
          </g>
        ))}
        <line x1={px(0)} y1={py(0)} x2={px(100)} y2={py(100)} stroke="#525252" strokeWidth="1" strokeDasharray="4 3" />
        <text x={px(62)} y={py(70)} fontSize="9" fill="#525252" transform={`rotate(-34 ${px(62)} ${py(70)})`}>
          precies op schema
        </text>
        <text x={W / 2 + pad.l / 2} y={H - 4} textAnchor="middle" fontSize="9" fill="#525252">
          Verstreken tijd tot de deadline
        </text>
        <text x={9} y={(H - pad.b) / 2} textAnchor="middle" fontSize="9" fill="#525252" transform={`rotate(-90 9 ${(H - pad.b) / 2})`}>
          Voortgang
        </text>
        {points.map(({ o, x, y }) => {
          const zone = scheduleZone(y, x);
          return (
            <a key={o.id} href={`/doelstellingen/${o.id}`}>
              <title>{`${o.code} · ${o.title}\n${STATUS_ICON[o.status]} ${OBJECTIVE_STATUS_LABEL[o.status]} · voortgang ${y}% · tijd ${x}%`}</title>
              <circle cx={px(x)} cy={py(y)} r="10" fill="transparent" />
              <circle cx={px(x)} cy={py(y)} r="5" fill={STATUS_COLOR[o.status]} stroke="#fff" strokeWidth="2" />
              {zone !== "ahead" && (
                <text x={px(x) + 7} y={py(y) + 3} fontSize="9" fill="#262626">
                  {o.code}
                </text>
              )}
            </a>
          );
        })}
      </svg>
      {points.length === 0 ? (
        <p className="mt-1 text-xs text-neutral-500">
          De punten verschijnen zodra doelstellingen met een deadline een voortgang hebben (getallen of een beoordeling).
        </p>
      ) : (
        <p className="mt-1 text-xs text-neutral-500">
          Boven de stippellijn = voor op schema. Achterlopers krijgen hun nummer.
          {missing > 0 && ` ${missing} doelstelling(en) zonder deadline of voortgang staan er niet in.`}
        </p>
      )}
    </div>
  );
}
