import { test } from "node:test";
import assert from "node:assert/strict";
import { displayVersion, majorOf, nextVersionState, parseVersionState, versionMessage } from "./app-version";

const build = (commit: string, extra: Partial<Parameters<typeof nextVersionState>[1]> = {}) => ({
  major: 1,
  commit,
  date: "2026-12-04T10:00:00.000Z",
  production: true,
  ...extra,
});

test("eerste update na 1.0 wordt 1.1, daarna 1.2", () => {
  const a = nextVersionState(null, build("aaa", { message: "Handleiding" }));
  assert.equal(a.changed, true);
  assert.deepEqual([a.state.major, a.state.minor], [1, 1]);
  assert.deepEqual(a.state.history[0], { version: "1.1", commit: "aaa", date: "2026-12-04T10:00:00.000Z", message: "Handleiding" });
  const b = nextVersionState(a.state, build("bbb"));
  assert.equal(b.state.history[0].version, "1.2");
  assert.equal(b.state.history.length, 2);
  assert.equal(b.state.history[0].message, undefined);
});

test("zelfde commit opnieuw bouwen of een voorbeeld-build telt niet", () => {
  const a = nextVersionState(null, build("aaa")).state;
  assert.equal(nextVersionState(a, build("aaa")).changed, false);
  const preview = nextVersionState(a, build("ccc", { production: false }));
  assert.equal(preview.changed, false);
  assert.equal(preview.state.minor, 1);
  assert.equal(nextVersionState(a, build("")).changed, false);
});

test("hoger hoofdnummer in package.json → x.0; lager wordt genegeerd", () => {
  const a = nextVersionState(null, build("aaa")).state;
  const two = nextVersionState(a, build("bbb", { major: 2 })).state;
  assert.deepEqual([two.major, two.minor], [2, 0]);
  assert.equal(two.history[0].version, "2.0");
  const next = nextVersionState(two, build("ccc", { major: 2 })).state;
  assert.equal(next.history[0].version, "2.1");
  const lower = nextVersionState(next, build("ddd", { major: 1 })).state;
  assert.equal(lower.history[0].version, "2.2");
});

test("hulpjes", () => {
  assert.equal(majorOf("1.0.0"), 1);
  assert.equal(majorOf("2.0.0"), 2);
  assert.equal(majorOf("kapot"), 1);
  assert.equal(versionMessage("Mijn werk: alles\n\nlange tekst"), "Mijn werk: alles");
  assert.equal(versionMessage("Merge branch 'x' of https://…"), undefined);
  assert.equal(versionMessage(""), undefined);
  assert.equal(parseVersionState("kapot"), null);
  assert.equal(parseVersionState('{"major":1,"minor":3,"commit":"x"}')?.minor, 3);
  assert.equal(displayVersion({ version: "1.4" }, "1.0.0"), "1.4");
  assert.equal(displayVersion({ version: "1.4", preview: true }, "1.0.0"), "1.4 (voorbeeld)");
  assert.equal(displayVersion(null, "2.0.0"), "2.0");
  assert.equal(displayVersion({ version: "<script>" }, "1.0.0"), "1.0");
});
