import type { ReactNode } from "react";
import { richHtml } from "@/lib/rich-text";

type Tag = "div" | "p" | "span" | "dd" | "td" | "li";

/**
 * Tekst uit een tekstvak tonen met zijn opmaak (vet, cursief, lijsten, kopjes, links) en regelovergangen. Werkt in server-
 * en clientcomponenten. De HTML komt uitsluitend uit `richHtml`, dat alle tekst eerst escapet.
 */
export function RichText({ text, className, as = "div", empty = null }: { text: string | null | undefined; className?: string; as?: Tag; empty?: ReactNode }) {
  if (!text || !text.trim()) {
    const T = as;
    // Een tabelcel of definitie blijft staan (anders verschuift de tabel); elders alleen de vervangende tekst.
    return as === "td" || as === "dd" || as === "li" || empty !== null ? <T className={className}>{empty}</T> : null;
  }
  const { html, block } = richHtml(text);
  // Een lijst of meerdere alinea's past niet in een <p> of <span>.
  const T = block && (as === "p" || as === "span") ? "div" : as;
  return <T className={`${block ? "rich" : "whitespace-pre-line"} ${className ?? ""}`.trim()} dangerouslySetInnerHTML={{ __html: html }} />;
}
