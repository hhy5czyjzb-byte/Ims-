/**
 * Opmaak in gewone tekstvelden (puur, getest; werkt op de server en in de browser).
 *
 * De tekst wordt opgeslagen als eenvoudige opmaaktaal, zodat hij overal leesbaar blijft (lijsten, exports, zoeken,
 * imports) en er geen HTML in de database komt:
 *   **vet**   *cursief*   [tekst](https://adres)   regel met "- " = opsomming   "1. " = genummerd   "### " = kopje
 * Elke regelovergang blijft een regelovergang; een lege regel = nieuwe alinea. Tekst zonder opmaak is dus gewoon tekst.
 * Weergave: `richHtml` (alles wordt eerst ge-escaped; alleen de opmaak hierboven wordt HTML). Editor: `richToEditorHtml`
 * en terug met `nodesToRich` (een HTML-boom uit de editor of uit geplakte tekst → opmaaktaal; alle andere opmaak valt weg).
 */

export type RNode = { type: "text"; text: string } | { type: "el"; tag: string; href?: string | null; children: RNode[] };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// Vet en cursief volgens de regels van CommonMark: een "**" opent alleen als er geen spatie op volgt (en bij een leesteken
// erna alleen na een spatie of leesteken) en sluit alleen na een niet-spatie. "VCA** en VCA**" opent dus niets, "Z**vet**"
// wel.
const isSpace = (c: string) => c === "" || /\s/.test(c);
const isPunct = (c: string) => /[\p{P}\p{S}]/u.test(c);
function canOpen(s: string, i: number, len: number) {
  const prev = s[i - 1] ?? "";
  const next = s[i + len] ?? "";
  if (isSpace(next)) return false;
  return !isPunct(next) || isSpace(prev) || isPunct(prev);
}
function canClose(s: string, i: number, len: number) {
  const prev = s[i - 1] ?? "";
  const next = s[i + len] ?? "";
  if (isSpace(prev)) return false;
  return !isPunct(prev) || isSpace(next) || isPunct(next);
}
/** Paren `mark` … `mark` vervangen door `open` … `close` (van links naar rechts, niet over een regelovergang). */
function emphasis(s: string, mark: string, open: string, close: string): string {
  let out = "";
  let i = 0;
  const len = mark.length;
  const isMark = (j: number) => s.startsWith(mark, j) && (len === 2 || (s[j - 1] !== "*" && s[j + 1] !== "*"));
  while (i < s.length) {
    if (isMark(i) && canOpen(s, i, len)) {
      let j = i + len + 1;
      let found = -1;
      while (j < s.length && s[j] !== "\n") {
        if (isMark(j) && canClose(s, j, len)) {
          found = j;
          break;
        }
        j++;
      }
      if (found > 0) {
        out += open + s.slice(i + len, found) + close;
        i = found + len;
        continue;
      }
    }
    out += s[i];
    i++;
  }
  return out;
}
const LINK = /\[([^\]\n]+)\]\(([^)\s]+)\)/g;
const ESCAPES: Record<string, string> = { "\\*": "", "\\[": "", "\\]": "", "\\\\": "" };
const UNESCAPE: Record<string, string> = { "": "*", "": "[", "": "]", "": "\\" };

export const safeHref = (url: string) => /^(https?:\/\/|mailto:)/i.test(url) || /^\/(?!\/)/.test(url);

function protect(s: string) {
  return s.replace(/\\[*[\]\\]/g, (m) => ESCAPES[m] ?? m);
}
function restore(s: string) {
  return s.replace(/[-]/g, (m) => UNESCAPE[m]);
}

/** Opmaak binnen een regel → veilige HTML. */
export function inlineHtml(text: string): string {
  let s = esc(protect(text));
  s = s.replace(LINK, (m, label: string, url: string) => {
    const raw = url.replace(/&amp;/g, "&");
    if (!safeHref(raw)) return m;
    // Een scherm in het IMS opent in hetzelfde tabblad, een website in een nieuw tabblad.
    return raw.startsWith("/") ? `<a href="${url}">${label}</a>` : `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  });
  s = emphasis(s, "**", "<strong>", "</strong>");
  s = emphasis(s, "*", "<em>", "</em>");
  return restore(s);
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: { n: number; text: string }[] }
  | { kind: "h"; text: string }
  | { kind: "blank" };

const BULLET = /^\s*[-•*]\s+(.*)$/;
const ORDERED = /^\s*(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s*#{1,6}\s+(.*)$/;

function blocks(text: string, keepBlank: boolean): Block[] {
  const out: Block[] = [];
  const last = () => out[out.length - 1];
  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    let m: RegExpExecArray | null;
    if (!line.trim()) {
      if (keepBlank) out.push({ kind: "blank" });
      else if (last() && last().kind !== "blank") out.push({ kind: "blank" });
    } else if ((m = BULLET.exec(line))) {
      const l = last();
      if (l?.kind === "ul") l.items.push(m[1]);
      else out.push({ kind: "ul", items: [m[1]] });
    } else if ((m = ORDERED.exec(line))) {
      const l = last();
      if (l?.kind === "ol") l.items.push({ n: Number(m[1]), text: m[2] });
      else out.push({ kind: "ol", items: [{ n: Number(m[1]), text: m[2] }] });
    } else if ((m = HEADING.exec(line))) out.push({ kind: "h", text: m[1] });
    else {
      const l = last();
      if (!keepBlank && l?.kind === "p") l.lines.push(line);
      else out.push({ kind: "p", lines: [line] });
    }
  }
  return out;
}

/**
 * Weergave. `block` = false als het één alinea zonder lijst of kopje is: dan is `html` alleen tekst met <br> en past hij
 * in elke plek (ook binnen een <p> of <span>).
 */
export function richHtml(text: string | null | undefined): { html: string; block: boolean } {
  if (!text) return { html: "", block: false };
  const bs = blocks(text, false).filter((b) => b.kind !== "blank");
  if (bs.length === 1 && bs[0].kind === "p") return { html: bs[0].lines.map(inlineHtml).join("<br>"), block: false };
  const html = bs
    .map((b) =>
      b.kind === "p"
        ? `<p>${b.lines.map(inlineHtml).join("<br>")}</p>`
        : b.kind === "ul"
          ? `<ul>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join("")}</ul>`
          : b.kind === "ol"
            ? `<ol>${b.items.map((i) => `<li value="${i.n}">${inlineHtml(i.text)}</li>`).join("")}</ol>`
            : b.kind === "h"
              ? `<h4>${inlineHtml(b.text)}</h4>`
              : "",
    )
    .join("");
  return { html, block: true };
}

/** HTML voor de editor: elke regel een <div>, lege regel <div><br></div>, lijsten als <ul>/<ol>, kopje als <h4>. */
export function richToEditorHtml(text: string | null | undefined): string {
  if (!text) return "";
  return blocks(text, true)
    .map((b) =>
      b.kind === "blank"
        ? "<div><br></div>"
        : b.kind === "p"
          ? b.lines.map((l) => `<div>${inlineHtml(l) || "<br>"}</div>`).join("")
          : b.kind === "ul"
            ? `<ul>${b.items.map((i) => `<li>${inlineHtml(i)}</li>`).join("")}</ul>`
            : b.kind === "ol"
              ? `<ol>${b.items.map((i) => `<li>${inlineHtml(i.text)}</li>`).join("")}</ol>`
              : `<h4>${inlineHtml(b.text)}</h4>`,
    )
    .join("");
}

// ── Editor / plakken → opmaaktaal ──────────────────────────────────────────────

/** Een "*" die als opmaakteken gelezen zou kunnen worden, krijgt een backslash; "VCA**" blijft zoals het is. */
function escapeText(s: string): string {
  const t = s.replace(/\\(?=[*[\]\\])/g, "\\\\").replace(/\[(?=[^\]\n]*\]\()/g, "\\[");
  let out = "";
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== "*") {
      out += t[i];
      continue;
    }
    // Een reeks sterretjes ("**") als geheel: alleen escapen als hij zou kunnen openen.
    let j = i;
    while (t[j] === "*") j++;
    const run = t.slice(i, j);
    out += canOpen(t, i, run.length) ? run.replace(/\*/g, "\\*") : run;
    i = j - 1;
  }
  return out;
}

const BLOCK_TAGS = new Set(["div", "p", "section", "article", "blockquote", "header", "footer", "pre", "address", "figure", "table", "tr", "tbody", "thead"]);
const HEADINGS = new Set(["h1", "h2", "h3", "h4", "h5", "h6"]);

/** Tekst binnen een regel (vet/cursief/link); <br> en blokken worden "\n". */
function inlineOf(nodes: RNode[]): string {
  let out = "";
  for (const n of nodes) {
    if (n.type === "text") {
      out += escapeText(n.text.replace(/[\r\n]+/g, " ").replace(/ /g, " "));
      continue;
    }
    const t = n.tag;
    if (t === "br") out += "\n";
    else if (t === "strong" || t === "b") out += wrap(inlineOf(n.children), "**");
    else if (t === "em" || t === "i") out += wrap(inlineOf(n.children), "*");
    else if (t === "a") {
      const label = inlineOf(n.children);
      out += n.href && safeHref(n.href) && label.trim() && !label.includes("\n") ? `[${label.trim()}](${n.href})` : label;
    } else if (t === "img" || t === "script" || t === "style") continue;
    else if (t === "td" || t === "th") out += `${inlineOf(n.children).trim()} | `;
    else if (BLOCK_TAGS.has(t) || HEADINGS.has(t) || t === "li" || t === "ul" || t === "ol") out += `\n${inlineOf(n.children)}\n`;
    else out += inlineOf(n.children);
  }
  return out;
}

/** Opmaaktekens om de tekst, met spaties en regelovergangen erbuiten ("**woord **" is geen opmaak). */
function wrap(inner: string, mark: string): string {
  return inner
    .split("\n")
    .map((seg) => {
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(seg)!;
      return m[2] ? `${m[1]}${mark}${m[2]}${mark}${m[3]}` : seg;
    })
    .join("\n");
}

/** HTML-boom (editor of geplakte tekst) → opmaaktaal. */
export function nodesToRich(nodes: RNode[]): string {
  const lines: string[] = [];
  let cur = "";
  const push = (s: string) => {
    const parts = s.split("\n");
    cur += parts[0];
    for (const p of parts.slice(1)) {
      lines.push(cur);
      cur = p;
    }
  };
  const endLine = () => {
    if (cur !== "") {
      lines.push(cur);
      cur = "";
    }
  };
  const walk = (list: RNode[]) => {
    for (const n of list) {
      if (n.type === "text") {
        if (n.text.trim() || cur !== "") push(inlineOf([n]));
        continue;
      }
      const t = n.tag;
      if (t === "br") {
        lines.push(cur);
        cur = "";
      } else if (t === "ul" || t === "ol") {
        endLine();
        let i = 0;
        const items = (nodes: RNode[]) => {
          for (const li of nodes) {
            if (li.type !== "el") continue;
            if (li.tag === "ul" || li.tag === "ol") {
              items(li.children);
              continue;
            }
            const nested = li.children.filter((c) => c.type === "el" && (c.tag === "ul" || c.tag === "ol"));
            const own = li.children.filter((c) => !nested.includes(c));
            const text = inlineOf(own)
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean)
              .join(" ");
            i++;
            if (text) lines.push(`${t === "ol" ? `${i}.` : "-"} ${text}`);
            for (const sub of nested) if (sub.type === "el") items(sub.children);
          }
        };
        items(n.children);
      } else if (HEADINGS.has(t)) {
        endLine();
        const text = inlineOf(n.children).replace(/\n+/g, " ").trim();
        if (text) lines.push(`### ${text}`);
      } else if (t === "tr") {
        endLine();
        const text = inlineOf(n.children)
          .replace(/\s*\|\s*$/, "")
          .trim();
        if (text) lines.push(text);
      } else if (BLOCK_TAGS.has(t) || t === "li") {
        endLine();
        walk(n.children);
        endLine();
      } else if (t === "img" || t === "script" || t === "style") continue;
      else push(inlineOf([n]));
    }
  };
  walk(nodes);
  endLine();
  // Lege regels aan het eind weg; meer dan één lege regel achter elkaar wordt er één.
  const text = lines.map((l) => l.replace(/[ \t]+$/g, "")).join("\n");
  return text.replace(/\n{3,}/g, "\n\n").replace(/^\n+|\n+$/g, "");
}

/** Zonder opmaaktekens, voor exports en korte weergaven (lijsten blijven "- …"). */
export function richToPlain(text: string | null | undefined): string {
  if (!text) return "";
  let s = protect(text);
  s = s.replace(LINK, (m, label: string, url: string) => (safeHref(url) ? `${label} (${url})` : m));
  s = emphasis(s, "**", "", "");
  s = emphasis(s, "*", "", "");
  s = s.replace(/^(\s*)#{1,6}\s+/gm, "$1");
  return restore(s);
}

/** Korte weergave zonder opmaaktekens (lijsten, titels): op één regel, afgekapt met "…". */
export function shortText(text: string | null | undefined, max: number): string {
  const s = richToPlain(text)
    .replace(/\s*\n\s*/g, " ")
    .trim();
  return s.length > max ? `${s.slice(0, max).trimEnd()}…` : s;
}
