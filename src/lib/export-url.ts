/** Exportadres met `formaat=xlsx` erbij (Excel in de huisstijl i.p.v. CSV). */
export function withXlsx(href: string): string {
  return `${href}${href.includes("?") ? "&" : "?"}formaat=xlsx`;
}
