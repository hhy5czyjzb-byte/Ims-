import Image from "next/image";
import type { ReactNode } from "react";
import { brand } from "@/theme/brand";
import { AppVersion } from "@/components/app-version";

/** Opmaak van de pagina's zonder login (inloggen, wachtwoord instellen): rode balken, logo, kaart in het midden. */
export function AuthShell({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <div className="h-3 bg-brand-red" />
      <main className="flex flex-1 items-center justify-center px-4">
        <div className="w-full max-w-md">
          <div className="card p-8">
            <Image src={brand.logo.color} alt={brand.companyName} width={260} height={58} priority className="mx-auto h-auto w-[260px]" />
            <h1 className="mt-6 text-center text-xl">{title}</h1>
            {intro && <p className="mt-1 text-center text-sm text-neutral-600">{intro}</p>}
            <div className="mt-6">{children}</div>
          </div>
          <p className="mt-4 text-center text-xs text-neutral-500">
            © {brand.companyName} · <AppVersion />
          </p>
        </div>
      </main>
      <div className="h-12 bg-brand-red-dark" />
    </div>
  );
}
