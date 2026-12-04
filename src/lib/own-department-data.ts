import { cache } from "react";
import { prisma } from "./db";
import { withOwnDepartment } from "./own-department";

/** Eigen bedrijfsonderdelen van een persoon (Stamgegevens → Gebruikers), één keer per verzoek. */
export const ownDisciplines = cache((userId: string) =>
  prisma.discipline
    .findMany({ where: { users: { some: { id: userId } } }, select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] })
    .catch(() => [] as { id: string; name: string }[]),
);

/** Zoekparameters van een lijst met de eigen afdeling als standaardfilter (zie `withOwnDepartment`). */
export async function applyOwnDepartment<T extends { discipline?: string }>(userId: string, raw: T) {
  const list = await ownDisciplines(userId);
  const { sp, own } = withOwnDepartment(
    raw,
    list.map((d) => d.id),
  );
  return { sp, own: { ...own, names: list.map((d) => d.name), raw: raw as Record<string, string | undefined> } };
}

export type OwnDepartmentState = Awaited<ReturnType<typeof applyOwnDepartment>>["own"];
