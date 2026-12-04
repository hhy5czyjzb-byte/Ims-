"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { requirePermission } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { safeAction, UserError, type ActionResult } from "@/lib/action-result";
import { parseForm } from "@/lib/forms";
import {
  addedSectionKey,
  buildManual,
  defaultSection,
  MANUAL,
  MANUAL_EDITS_KEY,
  MANUAL_TEXT_MAX,
  parseManualEdits,
  sectionAnchor,
  type ManualEdits,
} from "@/lib/manual";

/** Handleiding aanpassen (alleen QHSE). De standaardtekst blijft in de code; aanpassingen staan in AppSetting `manual.edits`. */

const sectionSchema = z.object({
  title: z.string().trim().min(1, "Vul een titel in.").max(200),
  text: z.string().trim().min(1, "Vul de tekst in.").max(MANUAL_TEXT_MAX, `De tekst is te lang (max. ${MANUAL_TEXT_MAX} tekens).`),
});
const chapterSchema = z.object({
  title: z.string().trim().min(1, "Vul een titel in.").max(200),
  summary: z.string().trim().max(500).default(""),
});

async function change(fn: (edits: ManualEdits) => { summary: string; entityId: string; details?: Prisma.InputJsonObject }) {
  const user = await requirePermission("manual.edit");
  const row = await prisma.appSetting.findUnique({ where: { key: MANUAL_EDITS_KEY } });
  const edits = parseManualEdits(row?.value);
  const log = fn(edits);
  const value = JSON.stringify(edits);
  await prisma.appSetting.upsert({
    where: { key: MANUAL_EDITS_KEY },
    create: { key: MANUAL_EDITS_KEY, value, updatedById: user.id },
    update: { value, updatedById: user.id },
  });
  await logAudit({ user, action: "UPDATE", entityType: "Manual", entityId: log.entityId, summary: log.summary, details: log.details });
  revalidatePath("/handleiding");
}

const chapterExists = (edits: ManualEdits, id: string) => MANUAL.some((c) => c.id === id) || edits.addedChapters.some((c) => c.id === id);
const sectionTitle = (edits: ManualEdits, key: string) =>
  buildManual(edits, { includeHidden: true })
    .flatMap((c) => c.sections)
    .find((s) => s.key === key)?.title ?? key;

export async function saveManualSection(key: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const data = parseForm(sectionSchema, formData);
    await change((edits) => {
      const before = buildManual(edits, { includeHidden: true })
        .flatMap((c) => c.sections)
        .find((s) => s.key === key);
      if (!before) throw new UserError("Dit onderdeel bestaat niet (meer). Ververs de pagina.");
      if (before.custom) {
        const a = edits.added.find((x) => addedSectionKey(x.id) === key)!;
        a.title = data.title;
        a.text = data.text;
      } else {
        const def = defaultSection(key)!;
        // Gelijk aan de standaard = geen aanpassing (dan komen latere verbeteringen van de standaardtekst wel door).
        if (def.title === data.title && def.text.trim() === data.text) delete edits.sections[key];
        else edits.sections[key] = data;
      }
      return {
        entityId: key,
        summary: `Handleiding gewijzigd: ${data.title}`,
        details: { before: { title: before.title, text: before.text }, after: data },
      };
    });
    redirect(`/handleiding#${sectionAnchor(key)}`);
  });
}

export async function resetManualSection(key: string): Promise<ActionResult> {
  return safeAction(async () => {
    await change((edits) => {
      const old = edits.sections[key];
      if (!old) throw new UserError("Dit onderdeel heeft geen eigen tekst.");
      delete edits.sections[key];
      return { entityId: key, summary: `Handleiding: standaardtekst teruggezet voor ${defaultSection(key)?.title ?? key}`, details: { before: old } };
    });
  });
}

/** Standaardonderdeel verbergen of weer tonen; een toegevoegd onderdeel wordt verwijderd. */
export async function hideManualSection(key: string, hide: boolean): Promise<ActionResult> {
  return safeAction(async () => {
    await change((edits) => {
      const title = sectionTitle(edits, key);
      const added = edits.added.find((x) => addedSectionKey(x.id) === key);
      if (added) {
        edits.added = edits.added.filter((x) => x !== added);
        return { entityId: key, summary: `Handleiding: onderdeel verwijderd: ${added.title}`, details: { before: added } };
      }
      if (!defaultSection(key)) throw new UserError("Dit onderdeel bestaat niet (meer). Ververs de pagina.");
      edits.hidden = hide ? [...new Set([...edits.hidden, key])] : edits.hidden.filter((k) => k !== key);
      return { entityId: key, summary: `Handleiding: onderdeel ${hide ? "verborgen" : "weer getoond"}: ${title}` };
    });
  });
}

export async function addManualSection(chapterId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const data = parseForm(sectionSchema, formData);
    const id = randomUUID().slice(0, 8);
    await change((edits) => {
      if (!chapterExists(edits, chapterId)) throw new UserError("Dit hoofdstuk bestaat niet (meer). Ververs de pagina.");
      edits.added.push({ id, chapterId, ...data });
      return { entityId: addedSectionKey(id), summary: `Handleiding: onderdeel toegevoegd: ${data.title}`, details: { after: data } };
    });
    redirect(`/handleiding#${sectionAnchor(addedSectionKey(id))}`);
  });
}

export async function saveManualChapter(chapterId: string, formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const data = parseForm(chapterSchema, formData);
    await change((edits) => {
      const added = edits.addedChapters.find((c) => c.id === chapterId);
      const def = MANUAL.find((c) => c.id === chapterId);
      if (added) Object.assign(added, data);
      else if (def) {
        if (def.title === data.title && def.summary === data.summary) delete edits.chapters[chapterId];
        else edits.chapters[chapterId] = data;
      } else throw new UserError("Dit hoofdstuk bestaat niet (meer). Ververs de pagina.");
      return { entityId: chapterId, summary: `Handleiding: hoofdstuk gewijzigd: ${data.title}`, details: { after: data } };
    });
    redirect(`/handleiding#${chapterId}`);
  });
}

export async function resetManualChapter(chapterId: string): Promise<ActionResult> {
  return safeAction(async () => {
    await change((edits) => {
      const old = edits.chapters[chapterId];
      if (!old) throw new UserError("Dit hoofdstuk heeft geen eigen titel.");
      delete edits.chapters[chapterId];
      return { entityId: chapterId, summary: `Handleiding: standaardtitel teruggezet voor hoofdstuk ${chapterId}`, details: { before: old } };
    });
  });
}

export async function addManualChapter(formData: FormData): Promise<ActionResult> {
  return safeAction(async () => {
    const data = parseForm(chapterSchema, formData);
    const id = `h-${randomUUID().slice(0, 8)}`;
    await change((edits) => {
      edits.addedChapters.push({ id, ...data });
      return { entityId: id, summary: `Handleiding: hoofdstuk toegevoegd: ${data.title}`, details: { after: data } };
    });
    redirect(`/handleiding?nieuw=${id}#${id}`);
  });
}

/** Alleen eigen hoofdstukken kunnen weg (met hun onderdelen); standaardonderdelen verberg je per onderdeel. */
export async function deleteManualChapter(chapterId: string): Promise<ActionResult> {
  return safeAction(async () => {
    await change((edits) => {
      const ch = edits.addedChapters.find((c) => c.id === chapterId);
      if (!ch) throw new UserError("Alleen eigen hoofdstukken kunnen worden verwijderd.");
      const sections = edits.added.filter((a) => a.chapterId === chapterId);
      edits.addedChapters = edits.addedChapters.filter((c) => c !== ch);
      edits.added = edits.added.filter((a) => a.chapterId !== chapterId);
      return { entityId: chapterId, summary: `Handleiding: hoofdstuk verwijderd: ${ch.title}`, details: { before: { ...ch, sections } } };
    });
  });
}
