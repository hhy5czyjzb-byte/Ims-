import { Field } from "@/components/ui";

/** Invulvelden van een vraag (kopje, nr., vraag, wat bekijken); gedeeld met de vragenlijst van een audit. */
export function QuestionFields({
  sections,
  q,
}: {
  sections: string[];
  q: { section?: string | null; clause?: string | null; question?: string; guidance?: string | null };
}) {
  const listId = `kopjes-${Math.abs([...sections.join("|")].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}`;
  return (
    <>
      <Field label="Kopje (optioneel)" className="md:col-span-3">
        <input name="section" list={listId} defaultValue={q.section ?? ""} className="input" placeholder="Bijv. Hoofdstuk 2 – Eisen aan de sloopaannemer" />
        <datalist id={listId}>
          {sections.map((s) => (
            <option key={s} value={s} />
          ))}
        </datalist>
      </Field>
      <Field label="Nr. / artikel (optioneel)">
        <input name="clause" maxLength={40} defaultValue={q.clause ?? ""} className="input" placeholder="2.1.3" />
      </Field>
      <Field label="Vraag" className="md:col-span-2">
        <textarea name="question" required rows={2} defaultValue={q.question ?? ""} className="input" />
      </Field>
      <Field label="Wat bekijken / bewijs (optioneel)" className="md:col-span-2">
        <textarea name="guidance" rows={2} defaultValue={q.guidance ?? ""} className="input" />
      </Field>
    </>
  );
}
