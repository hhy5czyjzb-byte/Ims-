import type { SupplierCriterionCategory, SupplierEvaluationStatus, SupplierStatus, SupplierType } from "@prisma/client";
import { CATEGORY_ORDER, countWeights, visibleScores } from "@/lib/supplier-evaluation";

/**
 * Bijlage van een beoordelingsronde (auditbewijs), zoals de oude Excel: leveranciers als rijen, criteria als kolommen
 * (code K1…, M1…, V1… met legenda), aantallen G/M/S, voorstel en eindoordeel. Gedeeld door Excel en de afdrukpagina.
 */

type ScoreIn = {
  category: SupplierCriterionCategory;
  description: string;
  sortOrder: number;
  onlyWithoutVca: boolean;
  value: string | null;
  note: string | null;
};
export type EvaluationIn = {
  supplier: { name: string; type: SupplierType; critical: boolean };
  evaluator: { name: string } | null;
  date: Date | null;
  status: SupplierEvaluationStatus;
  vca: boolean;
  proposed: SupplierStatus | null;
  verdict: SupplierStatus | null;
  verdictReason: string | null;
  summary: string | null;
  scores: ScoreIn[];
  actions: { number: number; title: string; status: string; deadline: Date | null; owner: string | null }[];
};

const PREFIX: Record<SupplierCriterionCategory, string> = { QUALITY: "K", ENVIRONMENT: "M", VCA: "V" };
/** Weergave van een score in de matrix. */
export const CELL: Record<string, string> = { G: "G", M: "M", S: "S", JA: "Ja", NEE: "Nee", NVT: "n.v.t." };

export function roundMatrix(evaluations: readonly EvaluationIn[]) {
  // Kolommen: alle criteria die in de ronde voorkomen, per categorie op volgorde.
  const seen = new Map<string, { category: SupplierCriterionCategory; sortOrder: number }>();
  for (const e of evaluations)
    for (const s of e.scores) if (!seen.has(s.description)) seen.set(s.description, { category: s.category, sortOrder: s.sortOrder });
  const columns: { code: string; description: string; category: SupplierCriterionCategory }[] = [];
  for (const cat of CATEGORY_ORDER) {
    const list = [...seen.entries()].filter(([, v]) => v.category === cat).sort((a, b) => a[1].sortOrder - b[1].sortOrder);
    list.forEach(([description], i) => columns.push({ code: `${PREFIX[cat]}${i + 1}`, description, category: cat }));
  }
  const rows = [...evaluations]
    .sort((a, b) => a.supplier.name.localeCompare(b.supplier.name, "nl"))
    .map((e) => {
      const visible = visibleScores(e.scores, e.vca);
      const counts = countWeights(visible);
      const values = columns.map((c) => {
        const s = e.scores.find((x) => x.description === c.description);
        if (!s) return "";
        if (e.vca && s.onlyWithoutVca) return "n.v.t.";
        return s.value ? CELL[s.value] : "";
      });
      const notes = columns
        .map((c) => ({ c, s: e.scores.find((x) => x.description === c.description) }))
        .filter((x) => x.s?.note && !(e.vca && x.s.onlyWithoutVca))
        .map((x) => ({ code: x.c.code, description: x.c.description, value: x.s!.value ? CELL[x.s!.value] : "", note: x.s!.note! }));
      return { ...e, values, counts, notes };
    });
  const verdicts = { APPROVED: 0, CONDITIONAL: 0, REJECTED: 0, open: 0 };
  for (const r of rows) {
    if (r.status === "RELEASED" && r.verdict && r.verdict !== "NEW") verdicts[r.verdict]++;
    else verdicts.open++;
  }
  return { columns, rows, verdicts };
}
