import { test } from "node:test";
import assert from "node:assert/strict";
import { generatePassword, hashPassword, hashToken, newToken, passwordProblem, verifyPassword } from "@/lib/passwords";

test("hashPassword/verifyPassword: juist en onjuist wachtwoord, elke hash met eigen salt", async () => {
  const h = await hashPassword("correct paard batterij");
  assert.ok(h.startsWith("scrypt$16384$8$1$"));
  assert.notEqual(h, await hashPassword("correct paard batterij"));
  assert.equal(await verifyPassword("correct paard batterij", h), true);
  assert.equal(await verifyPassword("verkeerd wachtwoord!", h), false);
  assert.equal(await verifyPassword("wat dan ook 123", null), false);
  assert.equal(await verifyPassword("wat dan ook 123", "onzin"), false);
});

test("passwordProblem: lengte, herhaling en e-mailadres", () => {
  assert.match(passwordProblem("kort", null)!, /minimaal 12/);
  assert.match(passwordProblem("lang genoeg wachtwoord", "anders")!, /niet gelijk/);
  assert.match(passwordProblem("jan.jansen-2026!", null, "jan.jansen@rouwmaat.nl")!, /e-mailadres/);
  assert.equal(passwordProblem("lang genoeg wachtwoord", "lang genoeg wachtwoord", "a@b.nl"), null);
});

test("generatePassword en newToken", () => {
  const p = generatePassword();
  assert.equal(p.length, 20);
  assert.equal(passwordProblem(p, null), null);
  const t = newToken();
  assert.equal(t.hash, hashToken(t.token));
  assert.ok(t.token.length >= 40);
});
