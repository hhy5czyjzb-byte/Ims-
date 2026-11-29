import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";

/**
 * Wachtwoorden van gebruikers (inlog met e-mail en wachtwoord): opgeslagen als scrypt-hash met een eigen salt per
 * wachtwoord; nooit het wachtwoord zelf. Eenmalige links bewaren alleen de sha-256 van de code.
 */

export const MIN_USER_PASSWORD = 12;
const KEYLEN = 64;
const PARAMS = { N: 16_384, r: 8, p: 1 };

const scrypt = (password: string, salt: Buffer, keylen: number, opts: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scryptCb(password, salt, keylen, { ...opts, maxmem: 64 * 1024 * 1024 }, (err, key) => (err ? reject(err) : resolve(key))),
  );

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, KEYLEN, PARAMS);
  return ["scrypt", PARAMS.N, PARAMS.r, PARAMS.p, salt.toString("base64"), key.toString("base64")].join("$");
}

/** Controleer een wachtwoord tegen de opgeslagen hash (constante tijd). Zonder hash wordt toch gerekend, zodat de tijd niets verraadt. */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const parts = (stored ?? "").split("$");
  const ok = parts.length === 6 && parts[0] === "scrypt";
  const [N, r, p] = ok ? parts.slice(1, 4).map(Number) : [PARAMS.N, PARAMS.r, PARAMS.p];
  const salt = ok ? Buffer.from(parts[4], "base64") : randomBytes(16);
  const expected = ok ? Buffer.from(parts[5], "base64") : randomBytes(KEYLEN);
  if (password.length > 1000 || expected.length !== KEYLEN) return false;
  const key = await scrypt(password, salt, KEYLEN, { N, r, p });
  return ok && timingSafeEqual(key, expected);
}

/** Melding als het wachtwoord niet voldoet, anders null. */
export function passwordProblem(password: string, repeat: string | null, email?: string): string | null {
  if (password.length < MIN_USER_PASSWORD) return `Het wachtwoord moet minimaal ${MIN_USER_PASSWORD} tekens lang zijn.`;
  if (password.length > 200) return "Het wachtwoord is te lang (maximaal 200 tekens).";
  if (repeat !== null && password !== repeat) return "De twee wachtwoorden zijn niet gelijk.";
  const local = (email ?? "").toLowerCase().split("@")[0];
  if (local.length >= 4 && password.toLowerCase().includes(local)) return "Gebruik geen (deel van het) e-mailadres in het wachtwoord.";
  if (/^(.)\1+$/.test(password)) return "Kies een minder voorspelbaar wachtwoord.";
  return null;
}

/** Sterk wachtwoord om voor te stellen (bijv. voor een vaste auditorinlog): 20 tekens zonder verwarrende tekens. */
export function generatePassword(length = 20): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789-_!";
  const limit = 256 - (256 % chars.length);
  let out = "";
  while (out.length < length) {
    for (const b of randomBytes(length * 2)) {
      if (b < limit && out.length < length) out += chars[b % chars.length];
    }
  }
  return out;
}

export const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");

/** Nieuwe code voor een eenmalige link: de code gaat in de link, alleen de hash in de database. */
export function newToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString("base64url");
  return { token, hash: hashToken(token) };
}
