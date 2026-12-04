import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/labels";
import { MODULES } from "@/lib/rbac-config";

export const metadata = { title: "Geen toegang" };

/** Doel van requirePagePermission en van een onderdeel dat voor de rol is uitgezet (Stamgegevens → Rollen en rechten). */
export default async function NoAccessPage({ searchParams }: { searchParams: Promise<{ onderdeel?: string }> }) {
  const user = await requireUser();
  const { onderdeel } = await searchParams;
  const part = MODULES.find((m) => m.key === onderdeel);
  return (
    <div className="card max-w-xl">
      <h1 className="text-xl">Geen toegang</h1>
      <p className="mt-2 text-sm text-neutral-600">
        {part ? (
          <>
            Het onderdeel <strong>{part.label}</strong> staat voor jouw rol uit.
          </>
        ) : (
          <>Je rol heeft geen rechten voor deze pagina.</>
        )}{" "}
        Je bent ingelogd als {user.name} ({ROLE_LABEL[user.role]}). Denk je dat je hier wel bij moet kunnen? Neem contact op met QHSE; die stelt de rechten per
        rol in onder Stamgegevens → Rollen en rechten.
      </p>
      <p className="mt-4 text-sm">
        <Link href="/">Naar het dashboard</Link>
      </p>
    </div>
  );
}
