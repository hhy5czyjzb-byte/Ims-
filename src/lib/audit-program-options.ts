import { prisma } from "@/lib/db";

/** Onderdelen van het auditprogramma per kopje, als keuzelijst voor het auditformulier. */
export async function programItemGroups() {
  const items = await prisma.auditProgramItem.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, group: true, name: true },
  });
  const groups: { label: string; options: { value: string; label: string }[] }[] = [];
  for (const i of items) {
    const label = i.group ?? "Onderdelen";
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.options.push({ value: i.id, label: i.name });
    else groups.push({ label, options: [{ value: i.id, label: i.name }] });
  }
  return groups;
}
