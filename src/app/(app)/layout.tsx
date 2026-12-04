import { cookies } from "next/headers";
import { Sidebar } from "@/components/sidebar";
import { MENU_COOKIE } from "@/lib/menu";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { LOCAL_USER, localMode } from "@/lib/env";
import { ROLE_LABEL } from "@/lib/labels";
import { PrintHeader } from "@/components/print-header";
import { hiddenModulesFor } from "@/lib/rbac";
import { MODULES } from "@/lib/rbac-config";
import { ROLE_PREVIEW_PATH } from "@/lib/role-preview";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  // Lokale modus: keuzelijst "Bekijken als" om met de rechten van een andere rol mee te kijken.
  const viewAs = localMode
    ? {
        currentId: user.id,
        users: (
          await prisma.user.findMany({
            where: { active: true },
            orderBy: [{ role: "asc" }, { name: "asc" }],
            select: { id: true, name: true, role: true, email: true, customRole: { select: { name: true } } },
          })
        ).map((u) => ({
          id: u.email === LOCAL_USER.email ? "" : u.id,
          label: `${u.name} (${u.customRole?.name ?? ROLE_LABEL[u.role]})${u.email === LOCAL_USER.email ? " — jijzelf" : ""}`,
          isSelf: u.email === LOCAL_USER.email,
          realId: u.id,
        })),
      }
    : null;
  const hidden = hiddenModulesFor(user);
  const cookieStore = await cookies();
  const menuCollapsed = cookieStore.get(MENU_COOKIE)?.value === "dicht";
  const hiddenHrefs = MODULES.filter((m) => hidden.includes(m.key)).flatMap((m) => m.paths);
  return (
    <div className="min-h-screen lg:flex">
      <Sidebar user={{ name: user.name, roleLabel: user.roleLabel }} viewAs={viewAs} hiddenHrefs={hiddenHrefs} initialCollapsed={menuCollapsed} />
      <main className="min-w-0 flex-1 px-4 py-4 sm:px-6 lg:px-8 lg:py-6" data-user-name={user.name}>
        <div className="mx-auto max-w-7xl">
          {/* Alleen bij afdrukken / PDF: logo en kenmerk in de koptekst van elke pagina. */}
          <PrintHeader userName={user.name} />
          {user.previewing && (
            <div
              role="status"
              className="sticky top-0 z-20 mb-4 flex flex-wrap items-center justify-between gap-2 rounded-md border border-violet-300 bg-violet-50 px-3 py-2 text-sm text-violet-900 print:hidden"
            >
              <span>
                Je bekijkt het IMS als <strong>{user.roleLabel}</strong> (voorbeeld). Menu, pagina&apos;s en knoppen zijn zoals deze rol ze ziet; wijzigen kan
                nu niet.
              </span>
              <a href={ROLE_PREVIEW_PATH} className="btn-secondary py-1 text-sm no-underline">
                Voorbeeld stoppen
              </a>
            </div>
          )}
          {user.role === "AUDITOR" && !user.previewing && (
            <p className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 print:hidden">
              Je bent ingelogd als <strong>auditor</strong>: je kunt bekijken, afdrukken en downloaden, maar niets wijzigen.
            </p>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
