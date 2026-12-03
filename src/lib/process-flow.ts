import { richToPlain } from "@/lib/rich-text";

/**
 * Processchema: controles en opmaak (puur, getest). Een proces is een lijst stappen (in volgorde) met overgangen
 * (van → naar, optioneel label). Het schema is verticaal: de hoofdlijn in kolom 0, zijtakken in kolom 1, terugloops
 * en overgangen die over andere stappen heen springen lopen langs de zijkant (links vanuit de hoofdlijn, rechts vanuit
 * een zijtak).
 */

export type StepKind = "ACTIVITY" | "DECISION" | "END";
export type RaciLetter = "R" | "A" | "C" | "I";

export type FlowStep = {
  id: string;
  name: string;
  type: StepKind;
  /** Wie is A (eindverantwoordelijk), voor in het schema. */
  accountable?: string | null;
  /** Kerntermijn (eerste regel van de termijn). */
  term?: string | null;
  raci?: { type: RaciLetter }[];
};
export type FlowTransition = { fromStepId: string; toStepId: string; label?: string | null };

export const STEP_KIND_LABEL: Record<StepKind, string> = { ACTIVITY: "Activiteit", DECISION: "Beslissing", END: "Einde" };

// ── Controles ────────────────────────────────────────────────

/** Meldingen per stap (leeg = in orde): precies één A, minstens één R, uitgaande overgangen per soort stap. */
export function stepProblems(step: FlowStep, transitions: FlowTransition[]): string[] {
  const out: string[] = [];
  const raci = step.raci ?? [];
  const a = raci.filter((r) => r.type === "A").length;
  if (a === 0) out.push("heeft geen A (eindverantwoordelijke)");
  if (a > 1) out.push(`heeft ${a}× A; dat moet er precies één zijn`);
  if (!raci.some((r) => r.type === "R")) out.push("heeft geen R (wie voert uit)");
  const outgoing = transitions.filter((t) => t.fromStepId === step.id);
  if (step.type === "DECISION") {
    if (outgoing.length < 2) out.push("is een beslissing en heeft minstens twee uitgaande overgangen nodig");
    else if (outgoing.some((t) => !t.label?.trim())) out.push("is een beslissing: geef elke uitgaande overgang een label (bijv. Ja / Nee)");
  } else if (step.type === "END") {
    if (outgoing.length) out.push("is een einde maar heeft toch een uitgaande overgang");
  } else if (!outgoing.length) {
    out.push("heeft geen uitgaande overgang (maak er een einde van of voeg een overgang toe)");
  }
  return out;
}

/** Alle meldingen voor het proces, met stapnummer en naam ervoor. */
export function processProblems(steps: FlowStep[], transitions: FlowTransition[]): string[] {
  const numbers = stepNumbers(steps);
  return steps.flatMap((s) => stepProblems(s, transitions).map((p) => `Stap ${numbers.get(s.id)} (${s.name}) ${p}.`));
}

/** Stapnummers 1, 2, 3 … in de volgorde van de stappen. */
export function stepNumbers(steps: { id: string }[]): Map<string, number> {
  return new Map(steps.map((s, i) => [s.id, i + 1]));
}

/** Kerntermijn: de eerste regel van de termijn. */
export function coreTerm(term: string | null | undefined): string | null {
  const lines = richToPlain(term)
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return null;
  // "Samen met de oorzaakanalyse:" zegt alleen iets met de regel erna.
  return lines[0].endsWith(":") && lines[1] ? `${lines[0]} ${lines[1]}` : lines[0];
}

// ── Opmaak ───────────────────────────────────────────────────

/** Tekst afbreken op woorden tot regels van maximaal `max` tekens (lange woorden worden niet afgekapt). */
export function wrapText(text: string, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (!line) line = word;
    else if (line.length + 1 + word.length <= max) line += ` ${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/**
 * De hoofdlijn: vanaf de eerste stap steeds de "gewone" vervolgstap — een overgang zonder label, anders "Ja", anders de
 * eerste — tot een einde, een stap zonder vervolg of een stap die al op de lijn staat.
 */
export function mainPath(steps: FlowStep[], transitions: FlowTransition[]): Set<string> {
  const path = new Set<string>();
  const order = new Map(steps.map((s, i) => [s.id, i]));
  let current = steps[0]?.id;
  while (current && !path.has(current)) {
    path.add(current);
    const outs = transitions.filter((t) => t.fromStepId === current && order.has(t.toStepId) && !path.has(t.toStepId));
    const next =
      outs.find((t) => !t.label?.trim()) ??
      outs.find((t) => /^ja\b/i.test(t.label?.trim() ?? "")) ??
      [...outs].sort((a, b) => order.get(a.toStepId)! - order.get(b.toStepId)!)[0];
    current = next?.toStepId;
  }
  return path;
}

export type FlowNode = {
  id: string;
  number: number;
  type: StepKind;
  x: number;
  y: number;
  w: number;
  h: number;
  column: 0 | 1;
  title: string[];
  meta: string[];
};
export type FlowEdge = { from: string; to: string; points: [number, number][]; label: string | null; labelAt: [number, number] | null; back: boolean };
export type FlowLayout = { width: number; height: number; nodes: FlowNode[]; edges: FlowEdge[] };

const NODE_W = 230;
const COL_GAP = 90;
const LABEL_ROOM = 54;
const ROW_GAP = 34;
const LANE = 16;
const PAD = 12;
const LINE_H = 16;
const META_H = 14;

/** Positie van elke stap en het pad van elke overgang (in px, voor een SVG). */
export function layoutFlow(steps: FlowStep[], transitions: FlowTransition[]): FlowLayout {
  const index = new Map(steps.map((s, i) => [s.id, i]));
  const valid = transitions.filter((t) => index.has(t.fromStepId) && index.has(t.toStepId) && t.fromStepId !== t.toStepId);
  const main = mainPath(steps, valid);

  // Welke overgangen lopen langs de zijkant? Die bepalen hoeveel ruimte er links en rechts nodig is.
  const column = (id: string): 0 | 1 => (main.has(id) ? 0 : 1);
  const blocked = (t: FlowTransition) => {
    const a = index.get(t.fromStepId)!;
    const b = index.get(t.toStepId)!;
    if (b <= a) return true; // terug omhoog
    const col = column(t.fromStepId);
    if (col !== column(t.toStepId)) return false;
    return steps.slice(a + 1, b).some((s) => column(s.id) === col);
  };
  const sideEdges = valid.filter(blocked);
  // Banen langs de zijkant: de langste sprong buitenom, zodat lijnen elkaar niet kruisen.
  const span = (t: FlowTransition) => Math.abs(index.get(t.toStepId)! - index.get(t.fromStepId)!);
  const laneOf = new Map<FlowTransition, number>();
  for (const side of [0, 1] as const) {
    sideEdges
      .filter((t) => column(t.fromStepId) === side)
      .sort((a, b) => span(b) - span(a))
      .forEach((t, i) => laneOf.set(t, i));
  }
  const leftLanes = sideEdges.filter((t) => column(t.fromStepId) === 0).length;
  const rightLanes = sideEdges.filter((t) => column(t.fromStepId) === 1).length;
  const hasSide = steps.some((s) => column(s.id) === 1);

  const x0 = PAD + (leftLanes ? leftLanes * LANE + LABEL_ROOM : 0);
  const x1 = x0 + NODE_W + COL_GAP;
  const nodes: FlowNode[] = [];
  let y = PAD;
  steps.forEach((s, i) => {
    const title = wrapText(s.name, 30);
    const meta = [s.accountable ? `A: ${s.accountable}` : null, ...(s.term ? wrapText(`⏱ ${s.term}`, 36) : [])].filter((v): v is string => !!v);
    const h = 30 + title.length * LINE_H + meta.length * META_H;
    const col = column(s.id);
    nodes.push({ id: s.id, number: i + 1, type: s.type, x: col === 0 ? x0 : x1, y, w: NODE_W, h, column: col, title, meta });
    y += h + ROW_GAP;
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const rightEdge = (hasSide ? x1 : x0) + NODE_W;
  const width = rightEdge + (rightLanes ? LABEL_ROOM + rightLanes * LANE : 0) + PAD;
  const height = y - ROW_GAP + PAD;

  // Uitgaande en inkomende zij-aansluitingen per stap verdelen zodat lijnen niet op elkaar liggen.
  const ports = new Map<string, number>();
  const port = (key: string) => {
    const n = ports.get(key) ?? 0;
    ports.set(key, n + 1);
    return n;
  };

  const edges: FlowEdge[] = valid.map((t) => {
    const a = byId.get(t.fromStepId)!;
    const b = byId.get(t.toStepId)!;
    const label = t.label?.trim() || null;
    const cx = (n: FlowNode) => n.x + n.w / 2;
    if (!blocked(t)) {
      if (a.column === b.column) {
        // Recht naar beneden.
        const p: [number, number][] = [
          [cx(a), a.y + a.h],
          [cx(b), b.y],
        ];
        return { from: a.id, to: b.id, points: p, label, labelAt: label ? [cx(a) + 6, a.y + a.h + 13] : null, back: false };
      }
      if (a.column === 0) {
        // Hoofdlijn → zijtak: rechts uit, dan omlaag de zijtak in.
        const yy = a.y + a.h / 2 + 4 + port(`out-r-${a.id}`) * 10;
        const p: [number, number][] = [
          [a.x + a.w, yy],
          [cx(b), yy],
          [cx(b), b.y],
        ];
        // Label onder de lijn: boven de lijn komen inkomende pijlen uit de zijtak binnen.
        return { from: a.id, to: b.id, points: p, label, labelAt: label ? [a.x + a.w + 6, yy + 13] : null, back: false };
      }
      // Zijtak → hoofdlijn: onder uit, dan links de hoofdstap in (rechterkant, bovenste deel).
      const yy = b.y + 12 + port(`in-r-${b.id}`) * 8;
      const p: [number, number][] = [
        [cx(a), a.y + a.h],
        [cx(a), yy],
        [b.x + b.w, yy],
      ];
      return { from: a.id, to: b.id, points: p, label, labelAt: label ? [cx(a) + 6, a.y + a.h + 13] : null, back: false };
    }
    // Langs de zijkant: vanuit de hoofdlijn links, vanuit een zijtak rechts.
    const back = index.get(t.toStepId)! <= index.get(t.fromStepId)!;
    const yOut = a.y + a.h / 2 + port(`out-side-${a.id}`) * 10;
    const yIn = b.y + b.h / 2 - 6 - port(`in-side-${b.id}`) * 8;
    if (a.column === 0) {
      const lane = PAD + 4 + laneOf.get(t)! * LANE;
      const p: [number, number][] = [
        [a.x, yOut],
        [lane, yOut],
        [lane, yIn],
        [b.x, yIn],
      ];
      return { from: a.id, to: b.id, points: p, label, labelAt: label ? [a.x - 6, yOut - 5] : null, back };
    }
    const lane = rightEdge + LABEL_ROOM + (rightLanes - 1 - laneOf.get(t)!) * LANE;
    const p: [number, number][] = [
      [a.x + a.w, yOut],
      [lane, yOut],
      [lane, yIn],
      [b.x + b.w, yIn],
    ];
    return { from: a.id, to: b.id, points: p, label, labelAt: label ? [a.x + a.w + 6, yOut - 5] : null, back };
  });

  return { width, height, nodes, edges };
}
