import type { RaciType } from "@prisma/client";
import { layoutFlow, type FlowStep, type FlowTransition } from "@/lib/process-flow";
import { RACI_CLASS, RACI_LABEL } from "@/lib/labels";

const RED = "#e30613";

/**
 * Verticaal processchema (SVG, zonder bibliotheek): activiteit = rechthoek, beslissing = gele achthoek met ◆,
 * einde = grijze rechthoek. Zijtakken rechts van de hoofdlijn, terugloops gestippeld langs de zijkant met het label bij
 * de pijl. Een klik op een stap springt naar de regel in de werkwijze-tabel (`#werkwijze-<id>`).
 */
export function ProcessFlow({ steps, transitions }: { steps: FlowStep[]; transitions: FlowTransition[] }) {
  if (!steps.length) return null;
  const l = layoutFlow(steps, transitions);
  const byId = new Map(l.nodes.map((n) => [n.id, n]));
  return (
    <figure className="process-flow card mb-6 overflow-x-auto p-3">
      <svg
        viewBox={`0 0 ${l.width} ${l.height}`}
        width={l.width}
        height={l.height}
        role="img"
        aria-label="Processchema"
        style={{ width: "100%", minWidth: Math.min(l.width, 520), maxWidth: l.width, height: "auto", display: "block", margin: "0 auto" }}
      >
        <defs>
          <marker id="pf-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#737373" />
          </marker>
          <marker id="pf-arrow-back" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" fill="#b8050f" />
          </marker>
        </defs>

        {l.edges.map((e, i) => (
          <polyline
            key={`e${i}`}
            points={e.points.map(([x, y]) => `${x},${y}`).join(" ")}
            fill="none"
            stroke={e.back ? "#b8050f" : "#737373"}
            strokeWidth={1.6}
            strokeDasharray={e.back ? "6 4" : undefined}
            markerEnd={`url(#${e.back ? "pf-arrow-back" : "pf-arrow"})`}
          />
        ))}

        {l.nodes.map((n) => {
          const step = steps.find((s) => s.id === n.id)!;
          const fill = n.type === "DECISION" ? "#fff7e0" : n.type === "END" ? "#f1f1f1" : "#ffffff";
          const stroke = n.type === "DECISION" ? "#d97706" : n.type === "END" ? "#a3a3a3" : "#d4d4d4";
          const c = 12;
          const shape =
            n.type === "DECISION" ? (
              <polygon
                points={`${n.x + c},${n.y} ${n.x + n.w - c},${n.y} ${n.x + n.w},${n.y + c} ${n.x + n.w},${n.y + n.h - c} ${n.x + n.w - c},${n.y + n.h} ${n.x + c},${n.y + n.h} ${n.x},${n.y + n.h - c} ${n.x},${n.y + c}`}
                fill={fill}
                stroke={stroke}
                strokeWidth={1.5}
              />
            ) : (
              <rect x={n.x} y={n.y} width={n.w} height={n.h} rx={n.type === "END" ? 18 : 8} fill={fill} stroke={stroke} strokeWidth={1.5} />
            );
          return (
            <a key={n.id} href={`#werkwijze-${n.id}`}>
              <title>{`Stap ${n.number}: ${step.name}`}</title>
              {shape}
              <text x={n.x + 12} y={n.y + 18} fontSize={11} fontWeight={700} fill={n.type === "END" ? "#525252" : RED}>
                {n.type === "DECISION" ? `◆ STAP ${n.number} · BESLISSING` : n.type === "END" ? `STAP ${n.number} · EINDE` : `STAP ${n.number}`}
              </text>
              {n.title.map((line, i) => (
                <text key={`t${i}`} x={n.x + 12} y={n.y + 36 + i * 16} fontSize={13} fontWeight={600} fill="#171717">
                  {line}
                </text>
              ))}
              {n.meta.map((line, i) => (
                <text key={`m${i}`} x={n.x + 12} y={n.y + 36 + n.title.length * 16 + 2 + i * 14} fontSize={11} fill="#525252">
                  {line}
                </text>
              ))}
            </a>
          );
        })}

        {l.edges.map((e, i) => {
          if (!e.label || !e.labelAt) return null;
          const from = byId.get(e.from)!;
          const anchor = e.labelAt[0] < from.x ? "end" : "start";
          return (
            <text
              key={`l${i}`}
              x={e.labelAt[0]}
              y={e.labelAt[1]}
              fontSize={11}
              fontWeight={700}
              textAnchor={anchor}
              fill={e.back ? "#b8050f" : "#404040"}
              stroke="#ffffff"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {e.label}
            </text>
          );
        })}
      </svg>
      <figcaption className="mt-2 text-xs text-neutral-500 print:hidden">
        Klik op een stap voor de werkwijze. ◆ = beslissing; gestippelde rode lijn = terug naar een eerdere stap.
      </figcaption>
    </figure>
  );
}

type MatrixStep = { id: string; name: string; raci: { type: RaciType; jobFunction: { name: string } | null; user: { name: string } | null }[] };

/** RACI-matrix: stappen als rijen, rollen als kolommen (in volgorde van eerste voorkomen), cellen R / A / C / I. */
export function RaciMatrix({ steps }: { steps: MatrixStep[] }) {
  const order: RaciType[] = ["R", "A", "C", "I"];
  const roles: string[] = [];
  for (const s of steps)
    for (const r of s.raci) {
      const name = r.jobFunction?.name ?? r.user?.name;
      if (name && !roles.includes(name)) roles.push(name);
    }
  if (!roles.length) return null;
  return (
    <section className="card mb-6 overflow-x-auto p-0">
      <h3 className="px-4 pt-3 font-semibold">RACI-matrix</h3>
      <p className="px-4 pb-2 text-xs text-neutral-500">
        R = {RACI_LABEL.R.toLowerCase()}, A = {RACI_LABEL.A.toLowerCase()}, C = {RACI_LABEL.C.toLowerCase()}, I = {RACI_LABEL.I.toLowerCase()}.
      </p>
      <table className="table text-sm" data-export-name="RACI-matrix">
        <thead>
          <tr>
            <th>Stap</th>
            {roles.map((r) => (
              <th key={r} className="text-center">
                {r}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) => (
            <tr key={s.id}>
              <td>
                <span className="mr-1 font-semibold text-brand-red">{i + 1}</span>
                {s.name}
              </td>
              {roles.map((role) => {
                const letters = order.filter((t) => s.raci.some((r) => r.type === t && (r.jobFunction?.name ?? r.user?.name) === role));
                return (
                  <td key={role} className="text-center whitespace-nowrap">
                    {letters.map((t) => (
                      <span key={t} className={`badge mx-0.5 w-6 justify-center font-bold ${RACI_CLASS[t]}`} title={RACI_LABEL[t]}>
                        {t}
                      </span>
                    ))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
