import { Field } from "@/components/ui";
import { RichTextarea } from "@/components/rich-textarea";

/** Invulvelden van een vraag (kopje, nr., vraag, bewijslast); gebruikt bij checklists en de vragenlijst van een audit. */
export function QuestionFields({
  sections,
  q,
  compact = false,
}: {
  sections: string[];
  q: { section?: string | null; clause?: string | null; question?: string; guidance?: string | null };
  compact?: boolean;
}) {
  const listId = `kopjes-${Math.abs([...sections.join("|")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}`;
  const span = (n: 1 | 2 | 3 | 4) => (compact ? "" : ({ 1: "", 2: "md:col-span-2", 3: "md:col-span-3", 4: "md:col-span-4" } as const)[n]);
  return (
    <>
      <Field label="Kopje (optioneel)" className={span(3)}>
        <input name="section" list={listId} defaultValue={q.section ?? ""} className="input" placeholder="Bijv. Hoofdstuk 2 – Eisen aan de sloopaannemer" />
        <datalist id={listId}>
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Field>
      <Field label="Nr. / artikel (optioneel)" className={span(1)}>
        <input name="clause" maxLength={40} defaultValue={q.clause ?? ""} className="input" placeholder="2.1.3" />
      </Field>
      <Field label="Vraag" className={span(2)}>
        <RichTextarea name="question" required rows={2} defaultValue={q.question ?? ""} />
      </Field>
      <Field label="Bewijslast (wat bekijken, optioneel)" className={span(2)}>
        <RichTextarea
          name="guidance"
          rows={2}
          defaultValue={q.guidance ?? ""}

          placeholder="Bijv. procedure, registraties, steekproef projectdossier"
        />
      </Field>
    </>
  );
}
