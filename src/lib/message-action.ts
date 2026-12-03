import { safeAction, type ActionResult } from "./action-result";

/** Uitkomst van een server-actie met een melding voor de gebruiker (bijv. "12 mails verstuurd"). */
export type MessageResult = { error?: string; message?: string };

/** Zoals `safeAction`, maar de functie geeft een melding terug die naast de knop verschijnt. */
export async function messageAction(fn: () => Promise<string>): Promise<MessageResult> {
  let message = "";
  const r: ActionResult = await safeAction(async () => {
    message = await fn();
  });
  return r?.error ? { error: r.error } : { message };
}
