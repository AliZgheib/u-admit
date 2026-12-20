import test from "node:test";
import assert from "node:assert/strict";
import { programConfigSchema, readConfig, type ProgramConfig } from "../config/program-config.js";
import { MAC } from "../config/uwindsor-programs.js";
import { evaluate } from "./evaluate.js";
import type { EnglishResult, Facts } from "./types.js";

// TOEFL iBT reports use a 1 to 6 scale for tests taken from 21 January 2026 and the 0 to 120 scale before
// it (ETS). The Graduate Calendar (Spring 2027) asks for 4.5; reports from before the change keep the old
// minimums. Each scale is its own test, and a score on the wrong scale for its date is not compared.
const asOf = new Date("2026-12-13");
const base: Facts = { documents: ["english_test"], english: [], letters: [], intake: "Fall 2027" };
const bothScales = (patch: (c: ProgramConfig) => void = () => {}): ProgramConfig => {
  const c = structuredClone(MAC);
  c.languageTests.tests.toefl_2026 = { enabled: true, minOverall: 4.5, minBand: null, maxAtMin: null };
  patch(c);
  return programConfigSchema.parse(c);
};
const toefl = (test: "toefl" | "toefl_2026", overall: number, testDate: string, part?: number): EnglishResult => ({
  test,
  overall,
  testDate,
  ...(part === undefined ? {} : { bands: { listening: part, reading: part, writing: part, speaking: part } }),
});
const english = (c: ProgramConfig, r: EnglishResult) => evaluate(c, { ...base, english: [r] }, asOf).results.find((x) => x.id === "english")!;

test("toefl: a 2026 result of 4.5 on the 1 to 6 scale is met", () => {
  const r = english(bothScales(), toefl("toefl_2026", 4.5, "2026-03-10"));
  assert.equal(r.status, "met");
  assert.equal(r.value, "TOEFL (1 to 6) 4.5");
});

test("toefl: a 2026 result of 4.0 on the 1 to 6 scale is flagged", () => {
  const r = english(bothScales(), toefl("toefl_2026", 4, "2026-03-10"));
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /overall 4 is below 4.5/);
});

test("toefl: a 2026 result entered on the 0 to 120 scale is not compared, and says how to enter it", () => {
  // A 2026 report also prints a comparable 0 to 120 total (90 for a 4.5). It must not be checked against 92.
  const r = english(bothScales(), toefl("toefl", 90, "2026-03-10", 23));
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /reported on the 1 to 6 scale\. Enter it as TOEFL iBT, 1 to 6/);
});

test("toefl: a result from before 21 January 2026 is still checked against 92 and 23 in each part", () => {
  assert.equal(english(bothScales(), toefl("toefl", 100, "2025-11-01", 24)).status, "met");
  const lowPart = english(bothScales(), { ...toefl("toefl", 100, "2025-11-01", 24), bands: { listening: 22, reading: 26, writing: 26, speaking: 26 } });
  assert.equal(lowPart.status, "concern");
  assert.equal(english(bothScales(), toefl("toefl", 90, "2025-11-01", 24)).status, "concern");
});

test("toefl: a 1 to 6 result dated before 21 January 2026 is not compared", () => {
  const r = english(bothScales(), toefl("toefl_2026", 5, "2026-01-20"));
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /reported on the 0 to 120 scale/);
});

test("toefl: the rule names both scales when both are accepted", () => {
  assert.match(english(bothScales(), toefl("toefl_2026", 5, "2026-03-10")).rule, /TOEFL 92 or TOEFL \(1 to 6\) 4\.5/);
});

test("toefl: a program saved before the 1 to 6 scale was added does not accept it", () => {
  const saved = JSON.parse(JSON.stringify(MAC)) as Record<string, any>;
  delete saved.languageTests.tests.toefl_2026;
  const read = readConfig(saved);
  assert.equal(read.languageTests.tests.toefl_2026.enabled, false);
  assert.match(english(read, toefl("toefl_2026", 5, "2026-03-10")).notes.join(" "), /TOEFL \(1 to 6\) is not an accepted test/);
});
