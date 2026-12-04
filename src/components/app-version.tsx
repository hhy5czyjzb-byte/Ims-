/**
 * Versie van de app (volgnummer per update, zie `src/lib/app-version.ts`), met "nog niet vrijgegeven" zolang
 * `imsReleased` in package.json false is. Werkt in server- en clientcomponenten (waarden komen uit `next.config.ts`).
 */
export function AppVersion({ className, withUpdate = false }: { className?: string; withUpdate?: boolean }) {
  const released = process.env.NEXT_PUBLIC_APP_RELEASED === "true";
  const commit = process.env.NEXT_PUBLIC_BUILD_COMMIT;
  return (
    <span className={className} title={commit ? `Build ${commit}` : undefined}>
      IMS versie {process.env.NEXT_PUBLIC_APP_VERSION}
      {!released && <span className="ml-1 rounded bg-amber-100 px-1 text-amber-800">nog niet vrijgegeven</span>}
      {withUpdate && process.env.NEXT_PUBLIC_BUILD_DATE && <> · update {process.env.NEXT_PUBLIC_BUILD_DATE}</>}
    </span>
  );
}
