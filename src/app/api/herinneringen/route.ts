import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { sendReminders } from "@/lib/reminders";

/**
 * Wekelijkse herinneringsmail, aangeroepen door Vercel Cron (zie `vercel.json`, maandagochtend).
 * Beveiligd met CRON_SECRET (Vercel stuurt "Authorization: Bearer <CRON_SECRET>" mee); zonder geheim wordt alles geweigerd.
 * Stuurt alleen als QHSE de mail heeft aangezet, en hooguit één keer per week.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || !header) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

function baseUrl(req: Request): string {
  const env = process.env.NEXTAUTH_URL?.replace(/\/+$/, "");
  if (env && !/localhost|127\.0\.0\.1/.test(env)) return env;
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  return new URL(req.url).origin;
}

export async function GET(req: Request) {
  if (!authorized(req.headers.get("authorization"))) return NextResponse.json({ error: "Niet toegestaan" }, { status: 401 });
  try {
    const r = await sendReminders({ trigger: "cron", baseUrl: baseUrl(req) });
    return NextResponse.json(r);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
