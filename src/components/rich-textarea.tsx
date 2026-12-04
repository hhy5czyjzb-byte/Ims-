"use client";

import { useEffect, useRef, useState } from "react";
import { nodesToRich, richToEditorHtml, safeHref, type RNode } from "@/lib/rich-text";

type Props = {
  name?: string;
  defaultValue?: string | null;
  rows?: number;
  required?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
  maxLength?: number;
  autoFocus?: boolean;
  "aria-label"?: string;
  /** Bij elke wijziging (opmaaktaal, zie `src/lib/rich-text.ts`). */
  onChange?: (value: string) => void;
  /** Bij het verlaten van het vak. */
  onBlur?: (value: string) => void;
};

function domToNodes(list: ArrayLike<ChildNode>): RNode[] {
  return Array.from(list).flatMap((n): RNode[] => {
    if (n.nodeType === Node.TEXT_NODE) return [{ type: "text", text: n.textContent ?? "" }];
    if (n.nodeType !== Node.ELEMENT_NODE) return [];
    const el = n as Element;
    return [{ type: "el", tag: el.tagName.toLowerCase(), href: el.getAttribute("href"), children: domToNodes(el.childNodes) }];
  });
}

const escHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Tekstvak met opmaak (vet, cursief, kopje, opsomming, genummerd, link). Werkt als een gewoon <textarea>: de waarde gaat
 * via een (onzichtbaar) tekstvak met `name` mee met het formulier, als eenvoudige opmaaktaal (geen HTML). De werkbalk
 * verschijnt zodra je in het vak klikt; Ctrl+B / Ctrl+I werken ook. Plakken uit Word of een website houdt alleen die
 * opmaak over.
 */
export function RichTextarea({ name, defaultValue, rows = 2, required, placeholder, className, id, autoFocus, onChange, onBlur, ...rest }: Props) {
  const editor = useRef<HTMLDivElement>(null);
  const hidden = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(!defaultValue);
  // Werkbalk vast op het scherm (position: fixed) boven het vak, of eronder als er boven geen ruimte is. Zo valt hij ook in
  // tabellen en scrollvakken nooit weg en verspringt er niets.
  const [bar, setBar] = useState<{ top: number; right: number } | null>(null);
  // Op een aanraakscherm (iPad, telefoon) staat de werkbalk gewoon boven het vak in de pagina: met het schermtoetsenbord open
  // klopt een vaste (fixed) positie in Safari niet en kwam de balk over andere invulvelden te liggen.
  const [inline, setInline] = useState(false);
  useEffect(() => setInline(window.matchMedia("(pointer: coarse)").matches), []);
  const place = () => {
    const el = editor.current;
    if (!el) return;
    if (inline) {
      setBar({ top: 0, right: 0 });
      return;
    }
    const r = el.getBoundingClientRect();
    const above = r.top - 40;
    setBar({ top: above >= 4 ? above : Math.min(r.bottom + 4, window.innerHeight - 40), right: Math.max(4, window.innerWidth - r.right) });
  };
  useEffect(() => {
    if (!bar) return;
    const on = () => place();
    window.addEventListener("scroll", on, true);
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on, true);
      window.removeEventListener("resize", on);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bar !== null]);
  const initial = defaultValue ?? "";

  const load = (value: string) => {
    if (editor.current) editor.current.innerHTML = richToEditorHtml(value);
    if (hidden.current) hidden.current.value = value;
    setEmpty(!value);
  };

  // Alleen bij het openen vullen (net als een gewoon tekstvak): een nieuwe defaultValue na opslaan zou anders de cursor
  // laten verspringen terwijl je typt. Wijzigformulieren krijgen een `key` op de gegevensversie en worden dan opnieuw opgebouwd.
  useEffect(() => {
    load(initial);
    const el = editor.current;
    // Toegankelijke naam: het label van het omliggende veld.
    if (el && !rest["aria-label"]) {
      const label = el.closest("label")?.querySelector(".label")?.textContent?.trim();
      if (label) el.setAttribute("aria-label", label);
    }
    if (autoFocus) el?.focus();
    // Formulier leegmaken (na toevoegen) → ook het vak leegmaken.
    const form = hidden.current?.form;
    const onReset = () => setTimeout(() => load(hidden.current?.defaultValue ?? ""), 0);
    form?.addEventListener("reset", onReset);
    return () => form?.removeEventListener("reset", onReset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const read = () => (editor.current ? nodesToRich(domToNodes(editor.current.childNodes)) : "");
  const changed = () => {
    const v = read();
    if (hidden.current) hidden.current.value = v;
    setEmpty(!v);
    onChange?.(v);
  };
  const exec = (cmd: string, value?: string) => {
    editor.current?.focus();
    document.execCommand("defaultParagraphSeparator", false, "div");
    document.execCommand(cmd, false, value);
    changed();
  };
  const inHeading = () => {
    const node = window.getSelection()?.anchorNode;
    const el = node instanceof Element ? node : node?.parentElement;
    return !!el?.closest("h1,h2,h3,h4,h5,h6");
  };
  const addLink = () => {
    const sel0 = window.getSelection();
    const saved = sel0 && sel0.rangeCount && editor.current?.contains(sel0.anchorNode) ? sel0.getRangeAt(0).cloneRange() : null;
    const url = window.prompt("Adres van de link (https://… of een scherm in het IMS, bijv. /acties)", "https://");
    editor.current?.focus();
    if (saved) {
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(saved);
    }
    if (!url || url === "https://") return;
    if (!safeHref(url)) {
      window.alert("Een link moet beginnen met https://, http://, mailto: of / (een scherm in het IMS, bijv. /acties).");
      return;
    }
    const sel = window.getSelection();
    if (sel && sel.isCollapsed) exec("insertHTML", `<a href="${escHtml(url)}">${escHtml(url)}</a>&nbsp;`);
    else exec("createLink", url);
  };
  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    e.preventDefault();
    const html = e.clipboardData.getData("text/html");
    const text = e.clipboardData.getData("text/plain");
    if (html) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      const md = nodesToRich(domToNodes(doc.body.childNodes));
      exec("insertHTML", richToEditorHtml(md));
    } else exec("insertText", text);
  };

  const Btn = ({ onClick, title, children }: { onClick: () => void; title: string; children: React.ReactNode }) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      tabIndex={-1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className="inline-flex h-7 min-w-7 items-center justify-center rounded border border-neutral-300 bg-white px-1.5 text-xs text-neutral-800 shadow-sm hover:border-neutral-400 hover:bg-neutral-100"
    >
      {children}
    </button>
  );

  const minHeight = `${Math.max(2.4, 1.25 * Math.max(1, rows) + 1.2)}rem`;
  return (
    <div className="rich-field relative">
      {/* Eerst in de volgorde: dan is dit het veld van een omliggend <label> (en niet een knop van de werkbalk). */}
      <textarea
        ref={hidden}
        name={name}
        defaultValue={initial}
        required={required}
        tabIndex={-1}
        aria-hidden
        onFocus={() => {
          const el = editor.current;
          if (!el) return;
          el.focus();
          const range = document.createRange();
          range.selectNodeContents(el);
          range.collapse(false);
          window.getSelection()?.removeAllRanges();
          window.getSelection()?.addRange(range);
        }}
        className="pointer-events-none absolute bottom-0 left-3 h-px w-px resize-none overflow-hidden border-0 p-0 opacity-0"
      />
      {/* Zwevend boven het vak (rechts), zodat het verschijnen ervan niets laat verspringen. */}
      <div
        className={`${inline ? "mb-1 w-fit" : "fixed z-50 shadow-md"} flex-wrap items-center gap-1 rounded-md border border-neutral-200 bg-white p-1 print:hidden ${bar ? "flex" : "hidden"}`}
        style={bar && !inline ? { top: bar.top, right: bar.right } : undefined}
        role="toolbar"
        aria-label="Opmaak"
      >
        <Btn onClick={() => exec("bold")} title="Vet (Ctrl+B)">
          <strong>B</strong>
        </Btn>
        <Btn onClick={() => exec("italic")} title="Cursief (Ctrl+I)">
          <em>I</em>
        </Btn>
        <Btn onClick={() => exec("formatBlock", inHeading() ? "div" : "h4")} title="Kopje aan/uit">
          Kop
        </Btn>
        <span className="mx-0.5 h-4 w-px bg-neutral-300" aria-hidden />
        <Btn onClick={() => exec("insertUnorderedList")} title="Opsomming">
          • Lijst
        </Btn>
        <Btn onClick={() => exec("insertOrderedList")} title="Genummerde lijst">
          1. Lijst
        </Btn>
        <span className="mx-0.5 h-4 w-px bg-neutral-300" aria-hidden />
        <Btn onClick={addLink} title="Link toevoegen">
          🔗
        </Btn>
        <Btn
          onClick={() => {
            exec("removeFormat");
            exec("unlink");
          }}
          title="Opmaak van de selectie weghalen"
        >
          ✕ opmaak
        </Btn>
      </div>
      <div
        ref={editor}
        id={id}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={rest["aria-label"]}
        aria-required={required || undefined}
        data-placeholder={placeholder}
        data-empty={empty ? "true" : undefined}
        onInput={changed}
        onFocus={place}
        onBlur={() => {
          setBar(null);
          onBlur?.(read());
        }}
        onPaste={onPaste}
        // In een <label> zou een klik anders de focus naar het onzichtbare tekstvak sturen.
        onClick={(e) => e.preventDefault()}
        style={{ minHeight }}
        className={`input rich rich-editor ${className ?? ""}`}
      />
    </div>
  );
}
