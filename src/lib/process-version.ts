/**
 * Versiebeheer van processen (puur, getest): versienummers en de momentopname die bij vrijgave wordt bewaard.
 * Eerste vrijgave = 1.0; daarna kleine wijziging = +0.1 (1.1, 1.2 … 1.10), grote wijziging = volgende hele versie (2.0).
 */

export type VersionKind = "minor" | "major";

export function nextProcessVersion(current: string | null | undefined, kind: VersionKind): string {
  const m = /^(\d+)\.(\d+)$/.exec(current?.trim() ?? "");
  if (!m) return "1.0";
  const major = Number(m[1]);
  const minor = Number(m[2]);
  return kind === "major" ? `${major + 1}.0` : `${major}.${minor + 1}`;
}

export type SnapshotStep = {
  id: string;
  name: string;
  type: "ACTIVITY" | "DECISION" | "END";
  description: string | null;
  term: string | null;
  imsLink: string | null;
  raci: { type: "R" | "A" | "C" | "I"; name: string; note: string | null }[];
  transitions: { toStepId: string; label: string | null }[];
  documents: { id: string; title: string }[];
  requirements: { id: string; normId: string; normCode: string; clause: string; title: string }[];
};

export type ProcessSnapshot = {
  name: string;
  code: string | null;
  purpose: string | null;
  description: string | null;
  input: string | null;
  output: string | null;
  owner: string | null;
  discipline: string | null;
  steps: SnapshotStep[];
};

type LiveProcess = {
  name: string;
  code: string | null;
  purpose: string | null;
  description: string | null;
  input: string | null;
  output: string | null;
  owner: { name: string } | null;
  discipline: { name: string } | null;
  steps: {
    id: string;
    name: string;
    type: SnapshotStep["type"];
    description: string | null;
    term: string | null;
    imsLink: string | null;
    raci: { type: SnapshotStep["raci"][number]["type"]; note: string | null; jobFunction: { name: string } | null; user: { name: string } | null }[];
    transitionsOut: { toStepId: string; label: string | null }[];
    documents: { id: string; title: string }[];
    requirements: { id: string; normId: string; clause: string; title: string; norm: { code: string } }[];
  }[];
};

/** Momentopname van een proces zoals het nu is (bij vrijgave). */
export function buildProcessSnapshot(p: LiveProcess): ProcessSnapshot {
  return {
    name: p.name,
    code: p.code,
    purpose: p.purpose,
    description: p.description,
    input: p.input,
    output: p.output,
    owner: p.owner?.name ?? null,
    discipline: p.discipline?.name ?? null,
    steps: p.steps.map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      description: s.description,
      term: s.term,
      imsLink: s.imsLink,
      raci: s.raci.map((r) => ({ type: r.type, name: r.jobFunction?.name ?? r.user?.name ?? "", note: r.note })),
      transitions: s.transitionsOut.map((t) => ({ toStepId: t.toStepId, label: t.label })),
      documents: s.documents.map((d) => ({ id: d.id, title: d.title })),
      requirements: s.requirements.map((r) => ({ id: r.id, normId: r.normId, normCode: r.norm.code, clause: r.clause, title: r.title })),
    })),
  };
}

/** Momentopname weer in de vorm die de procespagina gebruikt (stappen met raci, overgangen, documenten en eisen). */
export function snapshotSteps(snap: ProcessSnapshot) {
  return snap.steps.map((s) => ({
    id: s.id,
    name: s.name,
    type: s.type,
    description: s.description,
    term: s.term,
    imsLink: s.imsLink,
    raci: s.raci.map((r, i) => ({ id: `${s.id}-r${i}`, type: r.type, note: r.note, jobFunction: { name: r.name }, user: null })),
    transitionsOut: s.transitions.map((t, i) => ({ id: `${s.id}-t${i}`, toStepId: t.toStepId, label: t.label })),
    documents: s.documents,
    requirements: s.requirements.map((r) => ({ id: r.id, normId: r.normId, clause: r.clause, title: r.title, norm: { code: r.normCode } })),
  }));
}

/** Momentopname lezen uit de database (JSON); onbekend formaat = null. */
export function parseSnapshot(value: unknown): ProcessSnapshot | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<ProcessSnapshot>;
  if (typeof v.name !== "string" || !Array.isArray(v.steps)) return null;
  return v as ProcessSnapshot;
}
