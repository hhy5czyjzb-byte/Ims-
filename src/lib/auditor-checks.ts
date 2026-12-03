/**
 * Onafhankelijkheid en competentie van de auditor (ISO 9001/14001 9.2.2 c: auditors objectief en onpartijdig; ISO 19011:
 * competentie). Puur en getest; signaleert alleen, blokkeert niets.
 */

export type AuditorCheckInput = {
  type: string; // AuditType
  auditor: string | null;
  auditee: string | null;
  title: string;
  scope: string | null;
  normCodes: string[];
  programCodes: (string | null)[];
  team: { columns: string[]; rows: { name: string; skills: string[] }[] };
  /** Namen van gebruikers met de rol QHSE (beheerders van het systeem). */
  qhseNames: string[];
};

export type AuditorCheck = { level: "warning" | "info"; text: string };

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** De afzonderlijke namen in een auditorveld ("Jan Jansen / Piet", "A en B"). */
export function personNames(text: string | null): string[] {
  if (!text) return [];
  return text
    .split(/[,;/&+\n]| en | and /i)
    .map((s) => s.replace(/\(.*?\)/g, "").trim())
    .filter((s) => s.length >= 2);
}

/** Zelfde persoon? Volledige naam, of voornaam + achternaam in dezelfde volgorde (tussenvoegsels mogen ontbreken). */
export function samePerson(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const wx = x.split(" ");
  const wy = y.split(" ");
  if (wx.length < 2 || wy.length < 2) return false; // één woord ("QHSE", "Jan") is te vaag
  return wx[0] === wy[0] && wx[wx.length - 1] === wy[wy.length - 1];
}

/** Woorden in een competentiekolom die bij een norm horen ("ISO 9001" → 9001; "VCA**" → vca). */
function normKeys(code: string): string[] {
  const c = norm(code);
  const keys = [...(c.match(/\d{3,5}/g) ?? [])];
  for (const w of ["vca", "co2", "svms", "asbest", "sc-530", "sc-540"]) if (c.includes(w)) keys.push(w);
  return keys.length ? keys : [c];
}

const SYSTEM_RE = /\b(systeem|managementsysteem|directie|qhse|kam|ims)\b/i;

export function auditorChecks(input: AuditorCheckInput): AuditorCheck[] {
  if (input.type !== "INTERNAL") return [];
  const out: AuditorCheck[] = [];
  const auditors = personNames(input.auditor);
  if (!auditors.length) {
    out.push({ level: "info", text: "Er is nog geen auditor ingevuld. Vul de auditor in, dan controleert het IMS onafhankelijkheid en competentie." });
    return out;
  }

  // 1. Eigen werk auditen
  const auditees = personNames(input.auditee);
  for (const a of auditors) {
    const hit = auditees.find((p) => samePerson(a, p));
    if (hit) out.push({ level: "warning", text: `${a} staat ook bij de auditee: een auditor audit niet zijn eigen werk (ISO 9001/14001 9.2.2 c).` });
  }

  // 2. QHSE audit het eigen systeem
  const systemAudit = input.programCodes.some((c) => c && /^(S|V)\d*$/i.test(c.trim())) || SYSTEM_RE.test(input.title) || SYSTEM_RE.test(input.scope ?? "");
  if (systemAudit) {
    const qhse = auditors.filter((a) => input.qhseNames.some((q) => samePerson(a, q)) || /\b(qhse|kam)\b/i.test(a));
    if (qhse.length)
      out.push({
        level: "warning",
        text: `${qhse.join(", ")} beheert het managementsysteem (QHSE) en audit hier het systeem zelf. Laat dit deel door een andere of externe auditor doen, of leg vast hoe de onpartijdigheid is geborgd.`,
      });
  }

  // 3. Competentie volgens het auditteam
  const { columns, rows } = input.team;
  if (columns.length && rows.length) {
    for (const a of auditors) {
      const member = rows.find((r) => samePerson(a, r.name));
      if (!member) {
        out.push({ level: "info", text: `${a} staat niet in het auditteam (Auditprogramma → Toelichting en criteria): competentie niet vastgelegd.` });
        continue;
      }
      const skills = new Set(member.skills.map(norm));
      for (const code of input.normCodes) {
        const keys = normKeys(code);
        const cols = columns.filter((c) => keys.some((k) => norm(c).includes(k)));
        if (cols.length && !cols.some((c) => skills.has(norm(c))))
          out.push({ level: "warning", text: `${member.name} is volgens het auditteam niet competent voor ${code} (kolom ${cols.join(", ")}).` });
      }
    }
  }
  return out;
}
