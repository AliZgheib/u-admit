import test from "node:test";
import assert from "node:assert/strict";
import { NEW_PROGRAM_CONFIG, programConfigSchema, readConfig, type DocType, type ProgramConfig } from "../config/program-config.js";
import { MAC } from "../config/uwindsor-programs.js";
import { evaluate } from "./evaluate.js";
import type { Facts } from "./types.js";

// A new program starts empty: it assumes nothing about the subject, and a check that is not set up is not run.
const asOf = new Date("2026-12-11");
const facts: Facts = {
  documents: ["transcript", "degree_certificate"],
  degree: { title: "Bachelor of Arts", field: "History", programYears: 3 },
  transcript: { average: { value: 55, scale: "percent" }, courses: [{ code: "HIST101", title: "Ancient History", percent: 52, status: "completed" }] },
  english: [],
  letters: [],
};
// The new-program settings with some documents switched on, the way an admin would.
const asking = (...types: DocType[]): ProgramConfig => {
  const c = structuredClone(NEW_PROGRAM_CONFIG);
  for (const t of types) c.documents[t] = "required";
  return programConfigSchema.parse(c);
};
const rows = (c: ProgramConfig, f: Facts) => evaluate(c, f, asOf).results;

test("new program: the starting settings are valid", () => {
  programConfigSchema.parse(NEW_PROGRAM_CONFIG);
});

test("new program: nothing about computer science or a particular university is assumed", () => {
  const text = JSON.stringify(NEW_PROGRAM_CONFIG).toLowerCase();
  for (const word of ["computer", "software", "algorithm", "database", "csci", "comp", "ielts6", "windsor", "mac"]) {
    assert.ok(!text.includes(word), word);
  }
  assert.deepEqual(NEW_PROGRAM_CONFIG.degree.relatedFields, []);
  assert.deepEqual(NEW_PROGRAM_CONFIG.mainSubject.codePrefixes, []);
  assert.deepEqual(NEW_PROGRAM_CONFIG.requiredSubjects.subjects, []);
});

test("new program: nothing is required", () => {
  assert.ok(Object.values(NEW_PROGRAM_CONFIG.documents).every((r) => r === "off"));
  assert.deepEqual(rows(NEW_PROGRAM_CONFIG, { documents: [], english: [], letters: [] }), []);
  assert.equal(evaluate(NEW_PROGRAM_CONFIG, facts, asOf).results.filter((r) => r.required).length, 0);
});

test("new program: only the documents turned on are checked, and no unset check appears", () => {
  const ids = rows(asking("transcript", "degree_certificate"), facts).map((r) => r.id);
  assert.deepEqual(ids.filter((id) => !id.startsWith("names")).sort(), ["degree", "doc_degree_certificate", "doc_transcript"].sort());
});

test("new program: any degree in any field passes, with no length minimum", () => {
  const degree = rows(asking("degree_certificate"), facts).find((r) => r.id === "degree");
  assert.equal(degree?.status, "met");
  assert.equal(degree?.rule, "Degree");
});

test("new program: missing documents are still reported", () => {
  const found = rows(asking("transcript"), { documents: [], english: [], letters: [] });
  assert.equal(found.find((r) => r.id === "doc_transcript")?.status, "missing");
});

test("new program: a field and a length that are set up are checked", () => {
  const c = structuredClone(asking("degree_certificate"));
  c.degree = { minYears: 4, relatedFields: ["history"], minLevel: null };
  const degree = rows(programConfigSchema.parse(c), facts).find((r) => r.id === "degree");
  assert.equal(degree?.status, "concern");
  assert.equal(degree?.rule, "4-year degree in a related field");
});

test("new program: the MAC settings still run every check MAC asks for", () => {
  const found = evaluate(MAC, facts, asOf).results.map((r) => r.id);
  for (const id of ["average", "main_subject_grades", "failed_courses", "degree"]) assert.ok(found.includes(id), id);
  // The calendar requires no subjects for MAC, so that check is not set up.
  assert.ok(!found.includes("required_subjects"));
});

test("a program saved with the old setting names still reads, with the same values", () => {
  const saved = JSON.parse(JSON.stringify(MAC)) as Record<string, any>;
  const { mainSubject, failedCourses, requiredSubjects, languageTests } = saved;
  saved.csGrades = { threshold: mainSubject.lowGradeBelow, maxBelow: mainSubject.maxLowGrades, csCodePrefixes: mainSubject.codePrefixes, retakePolicy: mainSubject.retakePolicy };
  saved.backlogs = failedCourses;
  saved.coreCourses = { minPercent: requiredSubjects.minPercent, maxMissing: requiredSubjects.maxMissing, categories: requiredSubjects.subjects };
  saved.english = languageTests;
  for (const key of ["mainSubject", "failedCourses", "requiredSubjects", "languageTests"]) delete saved[key];
  assert.deepEqual(readConfig(saved), MAC);
});
