import test from "node:test";
import assert from "node:assert/strict";
import { programConfigSchema, type DocType, type ProgramConfig } from "../config/program-config.js";
import { MAC } from "../config/uwindsor-programs.js";
import { evaluate } from "./evaluate.js";
import type { Facts } from "./types.js";

// A document's setting decides whether its content is checked: required always, optional only when the
// applicant gave it, off never.
type Requirement = ProgramConfig["documents"][DocType];
const asOf = new Date("2026-12-11");
const empty: Facts = { documents: [], english: [], letters: [] };
// MAC with one required subject added (MAC itself asks for none), so every transcript check is present.
const BASE: ProgramConfig = programConfigSchema.parse({
  ...structuredClone(MAC),
  requiredSubjects: { minPercent: 50, maxMissing: 0, subjects: [{ id: "algorithms", label: "Algorithms", keywords: ["algorithm"] }] },
});
const cfgWith = (doc: DocType, req: Requirement): ProgramConfig => {
  const c = structuredClone(BASE);
  c.documents[doc] = req;
  return programConfigSchema.parse(c);
};
const ids = (c: ProgramConfig, f: Facts) => evaluate(c, f, asOf).results.map((r) => r.id);

const CONTENT: [DocType, string[]][] = [
  ["statement", ["statement"]],
  ["degree_certificate", ["degree"]],
  ["transcript", ["average", "main_subject_grades", "failed_courses", "required_subjects"]],
  ["english_test", ["english"]],
  ["reference_letter", ["letters"]],
];

test("documents setting: required shows the content checks even with nothing given", () => {
  const found = ids(BASE, empty);
  for (const [, rows] of CONTENT) for (const id of rows) assert.ok(found.includes(id), id);
});

test("documents setting: off removes both the document row and the content checks", () => {
  for (const [doc, rows] of CONTENT) {
    const found = ids(cfgWith(doc, "off"), empty);
    assert.ok(!found.includes(`doc_${doc}`) && !found.includes(doc), `${doc} row`);
    for (const id of rows) assert.ok(!found.includes(id), `${doc}: ${id} should be gone`);
  }
});

test("documents setting: optional and not given adds nothing; optional and given is checked", () => {
  const without = evaluate(cfgWith("statement", "optional"), empty, asOf).results;
  assert.ok(!without.some((r) => r.id === "statement"));
  const withIt = evaluate(cfgWith("statement", "optional"), { ...empty, documents: ["statement"], statement: { wordCount: 400 } }, asOf).results;
  assert.equal(withIt.find((r) => r.id === "statement")?.status, "met");
});

test("documents setting: optional letters are checked once a letter is entered", () => {
  const c = cfgWith("reference_letter", "optional");
  assert.ok(!ids(c, empty).includes("letters"));
  assert.ok(ids(c, { ...empty, letters: [{}] }).includes("letters"));
});

test("documents setting: a check that is off does not count in the summary", () => {
  const all = evaluate(BASE, empty, asOf);
  const off = evaluate(cfgWith("reference_letter", "off"), empty, asOf);
  const total = (e: typeof all) => Object.values(e.summary).reduce((a, b) => a + b, 0);
  assert.equal(total(off), total(all) - 2); // the letters document row and the letters check
});
