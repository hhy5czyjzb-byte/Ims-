import type { ObjectiveStatus } from "@prisma/client";
import { objectiveProgress } from "@/lib/objectives";

/** Symbool per status: status nooit alleen met kleur (ring, routekaart, op-koers-meter). */
export const STATUS_ICON: Record<ObjectiveStatus, string> = {
  ACHIEVED: "✓",
  ON_TRACK: "↗",
  PARTIAL: "◐",
  AT_RISK: "!",
  OFF_TRACK: "↓",
  NOT_ACHIEVED: "✕",
  NOT_ASSESSED: "?",
  CANCELLED: "–",
};

type Num = number | string | { toString(): string } | null | undefined;
const num = (v: Num) => (v === null || v === undefined ? null : Number(v));

/**
 * Voortgang in % voor de grafieken: uit de getallen (nulmeting → streefwaarde → gemeten), anders de handmatige voortgang
 * van de laatste beoordeling; behaald zonder getal = 100 %. Null als er niets bekend is.
 */
export function visualProgress(
  o: { status: ObjectiveStatus; baselineValue?: Num; targetValue?: Num; currentValue?: Num },
  lastReviewPct: number | null | undefined,
): number | null {
  const p = objectiveProgress(num(o.baselineValue), num(o.targetValue), num(o.currentValue));
  if (p) return p.pct;
  if (lastReviewPct !== null && lastReviewPct !== undefined) return Math.max(0, Math.min(100, Math.round(lastReviewPct)));
  if (o.status === "ACHIEVED") return 100;
  return null;
}

/** Verstreken tijd in % van start naar deadline (0–100); null zonder deadline of als de deadline niet na de start ligt. */
export function elapsedPct(start: Date | null | undefined, deadline: Date | null | undefined, now = new Date()): number | null {
  if (!start || !deadline || deadline <= start) return null;
  const pct = ((now.getTime() - start.getTime()) / (deadline.getTime() - start.getTime())) * 100;
  return Math.max(0, Math.min(100, Math.round(pct)));
}

/** Zone in de op-koers-meter: voortgang t.o.v. de verstreken tijd (zelfde grenzen als `suggestStatus`). */
export type ScheduleZone = "ahead" | "behind" | "far-behind";
export function scheduleZone(progress: number, elapsed: number): ScheduleZone {
  if (progress >= elapsed - 10) return "ahead";
  if (progress >= elapsed - 30) return "behind";
  return "far-behind";
}

/** Periode van de routekaart: van 1 januari van het vroegste jaar (start of vandaag) t/m 31 december van de laatste deadline. */
export function timelineRange(items: { start: Date | null; deadline: Date | null }[], now = new Date()): { from: Date; to: Date } {
  const years = [now.getUTCFullYear()];
  for (const i of items) {
    if (i.start) years.push(i.start.getUTCFullYear());
    if (i.deadline) years.push(i.deadline.getUTCFullYear());
  }
  const first = Math.min(...years);
  const last = Math.max(...years, first);
  return { from: new Date(Date.UTC(first, 0, 1)), to: new Date(Date.UTC(last + 1, 0, 1)) };
}

/** Positie van een datum binnen de periode in % (begrensd op 0–100). */
export function positionPct(d: Date, range: { from: Date; to: Date }): number {
  const pct = ((d.getTime() - range.from.getTime()) / (range.to.getTime() - range.from.getTime())) * 100;
  return Math.max(0, Math.min(100, pct));
}

/** Kwartalen in de periode (voor de as van de routekaart): positie en label. */
export function quarterTicks(range: { from: Date; to: Date }): { year: number; quarter: number; left: number; width: number }[] {
  const out: { year: number; quarter: number; left: number; width: number }[] = [];
  for (let y = range.from.getUTCFullYear(); y < range.to.getUTCFullYear(); y++) {
    for (let q = 0; q < 4; q++) {
      const a = positionPct(new Date(Date.UTC(y, q * 3, 1)), range);
      const b = positionPct(new Date(Date.UTC(y, q * 3 + 3, 1)), range);
      out.push({ year: y, quarter: q + 1, left: a, width: b - a });
    }
  }
  return out;
}
