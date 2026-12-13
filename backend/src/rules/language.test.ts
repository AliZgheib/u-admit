import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, programConfigSchema, readConfig, type ProgramConfig } from "../config/program-config.js";
import { evaluate } from "./evaluate.js";
import type { EnglishResult, Facts } from "./types.js";

// English and French each have their own document setting and their own check. English stays as it was;
// French is for programs at other universities.
const asOf = new Date("2026-12-11");
const base: Facts = { documents: [], english: [], letters: [], intake: "Fall 2027" };
const withResults = (english: EnglishResult[], extra: Partial<Facts> = {}): Facts => ({ ...base, english, ...extra });
const cfgWith = (patch: (c: ProgramConfig) => void): ProgramConfig => {
  const c = structuredClone(DEFAULT_CONFIG);
  patch(c);
  return programConfigSchema.parse(c);
};
const row = (c: ProgramConfig, f: Facts, id: "english" | "french") => evaluate(c, f, asOf).results.find((r) => r.id === id);
// A program that asks for French and not English.
const french = (c: ProgramConfig) => {
  c.documents.english_test = "off";
  c.documents.french_test = "required";
  for (const t of ["tef", "tcf", "delf"] as const) c.english.tests[t].enabled = true;
};
const ielts: EnglishResult = { test: "ielts", overall: 7, bands: { listening: 7, reading: 7, writing: 7, speaking: 7 }, testDate: "2026-08-01" };
const tef = (overall: number, bands?: EnglishResult["bands"]): EnglishResult => ({ test: "tef", overall, bands, testDate: "2026-08-01" });

test("french: a program saved before French tests existed asks for no French test", () => {
  const old = structuredClone(DEFAULT_CONFIG) as Record<string, any>;
  delete old.documents.french_test;
  for (const k of ["tef", "tcf", "delf"]) delete old.english.tests[k];
  for (const k of Object.keys(old.english.tests)) delete old.english.tests[k].maxAgeMonths;
  const c = readConfig(old);
  assert.equal(c.documents.french_test, "off");
  assert.equal(c.english.tests.tef.enabled, false);
  assert.equal(c.english.tests.ielts.maxAgeMonths, null);
});

test("french: an English program ignores a French result and shows no French row", () => {
  const f = withResults([tef(5), ielts]);
  assert.equal(row(DEFAULT_CONFIG, f, "english")?.status, "met");
  assert.deepEqual(row(DEFAULT_CONFIG, f, "english")?.notes, []);
  assert.equal(row(DEFAULT_CONFIG, f, "french"), undefined);
});

test("french: an English program with only a French result has no English test", () => {
  assert.equal(row(DEFAULT_CONFIG, withResults([tef(5)]), "english")?.status, "missing");
});

test("french: a French program checks levels and names them", () => {
  const c = cfgWith(french);
  const ok = row(c, withResults([tef(4)]), "french");
  assert.equal(ok?.label, "French proficiency");
  assert.equal(ok?.status, "met");
  assert.match(ok!.value, /TEF Canada B2/);
  const low = row(c, withResults([tef(3)]), "french");
  assert.equal(low?.status, "concern");
  assert.ok(low?.notes.some((n) => n.includes("B1 is below B2")));
  assert.equal(row(c, withResults([tef(4)]), "english"), undefined);
});

test("french: the single-part minimum uses levels", () => {
  const c = cfgWith((x) => { french(x); x.english.tests.tef.minBand = 3; });
  const e = row(c, withResults([tef(4, { listening: 4, reading: 4, writing: 2, speaking: 4 })]), "french");
  assert.equal(e?.status, "concern");
  assert.ok(e?.notes.some((n) => n.includes("writing A2 below B1")));
});

test("french: a DELF diploma never expires and needs no intake", () => {
  const c = cfgWith(french);
  const old: EnglishResult = { test: "delf", overall: 4, testDate: "2015-01-01" };
  assert.equal(row(c, withResults([old], { intake: undefined }), "french")?.status, "met");
});

test("french: an expiring French test without an intake asks for it", () => {
  const c = cfgWith(french);
  assert.equal(row(c, withResults([{ test: "tcf", overall: 5, testDate: "2026-08-01" }], { intake: undefined }), "french")?.status, "unclear");
});

test("french: a limit set for one test replaces the program-wide limit", () => {
  const set = (months: number | null) => cfgWith((x) => { x.english.validAtTermStart = false; x.english.tests.ielts.maxAgeMonths = months; });
  const old: EnglishResult = { ...ielts, testDate: "2026-01-01" };
  assert.equal(row(set(6), withResults([old]), "english")?.status, "concern");
  assert.equal(row(set(null), withResults([old]), "english")?.status, "met");
});

test("french: a program that asks for both judges each language on its own results", () => {
  const c = cfgWith((x) => { french(x); x.documents.english_test = "required"; });
  const both = withResults([ielts, tef(4)]);
  assert.equal(row(c, both, "english")?.status, "met");
  assert.equal(row(c, both, "french")?.status, "met");
  const onlyEnglish = withResults([ielts]);
  assert.equal(row(c, onlyEnglish, "english")?.status, "met");
  assert.equal(row(c, onlyEnglish, "french")?.status, "missing");
});

test("french: optional French is checked only when a French result is given", () => {
  const c = cfgWith((x) => { x.documents.french_test = "optional"; for (const t of ["tef", "tcf", "delf"] as const) x.english.tests[t].enabled = true; });
  assert.equal(row(c, withResults([ielts]), "french"), undefined);
  assert.equal(row(c, withResults([ielts, tef(4)]), "french")?.status, "met");
});

test("french: a French test document row appears only when it is asked for", () => {
  const ids = (c: ProgramConfig) => evaluate(c, withResults([]), asOf).results.map((r) => r.id);
  assert.ok(!ids(DEFAULT_CONFIG).includes("doc_french_test"));
  assert.ok(ids(cfgWith(french)).includes("doc_french_test"));
});

test("french: the country exemption applies to the English test only", () => {
  const degree = { title: "Bachelor of Science", field: "Computer Science", country: "Canada", awardedOn: "2026-06-01" };
  const both = cfgWith((x) => { french(x); x.documents.english_test = "required"; });
  const f = withResults([], { degree });
  assert.equal(row(both, f, "english")?.status, "met");
  assert.equal(row(both, f, "french")?.status, "missing");
});

test("french: a result's date is required, except for a diploma that never expires", async () => {
  const { factsSchema } = await import("./facts-schema.js");
  const mk = (r: EnglishResult) => factsSchema.safeParse({ ...base, english: [r] }).success;
  assert.equal(mk({ test: "ielts", overall: 7, testDate: "" }), false);
  assert.equal(mk({ test: "delf", overall: 4, testDate: "" }), true);
  assert.equal(mk({ test: "tef", overall: 4, testDate: "" }), false);
  assert.equal(mk({ test: "ielts", overall: 7, testDate: "2026-08-01" }), true);
});
