import test from "node:test";
import assert from "node:assert/strict";
import { NEW_PROGRAM_CONFIG, programConfigSchema, readConfig, type ProgramConfig } from "../config/program-config.js";
import { MAC } from "../config/uwindsor-programs.js";
import { evaluate } from "./evaluate.js";
import type { Facts } from "./types.js";

// A program can ask for a degree of at least some level, such as a master's for a PhD. The Graduate Calendar
// (Spring 2027) asks PhD applicants for "a Master's degree or, in exceptional cases, a four-year Bachelor's
// degree", so a bachelor's is flagged for the reviewer, not failed.
const asOf = new Date("2026-12-13");
const program = (patch: (c: ProgramConfig) => void): ProgramConfig => {
  const c = structuredClone(NEW_PROGRAM_CONFIG);
  c.documents.degree_certificate = "required";
  patch(c);
  return programConfigSchema.parse(c);
};
const masters = program((c) => (c.degree = { minYears: 0, relatedFields: ["computer science"], minLevel: "master" }));
const withDegree = (degree: Facts["degree"]): Facts => ({ documents: ["degree_certificate"], degree, english: [], letters: [] });
const degreeRow = (c: ProgramConfig, f: Facts) => evaluate(c, f, asOf).results.find((r) => r.id === "degree")!;

test("degree level: a master's meets a master's minimum", () => {
  const r = degreeRow(masters, withDegree({ title: "Master of Science", field: "Computer Science", level: "master" }));
  assert.equal(r.status, "met");
  assert.equal(r.rule, "Master's degree in a related field");
});

test("degree level: a doctorate is above a master's minimum", () => {
  assert.equal(degreeRow(masters, withDegree({ title: "Doctor of Philosophy", field: "Computer Science", level: "doctorate" })).status, "met");
});

test("degree level: a bachelor's is flagged for review when a master's is asked for", () => {
  const r = degreeRow(masters, withDegree({ title: "Bachelor of Science", field: "Computer Science", level: "bachelor", programYears: 4 }));
  assert.equal(r.status, "concern");
  assert.deepEqual(r.notes, ["A bachelor's degree; the program asks for a master's."]);
});

test("degree level: a level that is not entered is unknown, not a failure", () => {
  const r = degreeRow(masters, withDegree({ title: "Diploma", field: "Computer Science" }));
  assert.equal(r.status, "unclear");
  assert.match(r.notes.join(" "), /degree level is not entered/);
});

test("degree level: a wrong field is still flagged when the level is unknown", () => {
  assert.equal(degreeRow(masters, withDegree({ title: "Diploma", field: "History" })).status, "concern");
});

test("degree level: length and level together read as one rule", () => {
  const c = program((c) => (c.degree = { minYears: 4, relatedFields: [], minLevel: "bachelor" }));
  assert.equal(degreeRow(c, withDegree({ title: "BSc", field: "Physics", level: "bachelor", programYears: 4 })).rule, "4-year bachelor's degree");
});

test("degree level: with no minimum level, any level passes and the rule reads as before", () => {
  const r = degreeRow(MAC, withDegree({ title: "Bachelor of Science", field: "Computer Science", programYears: 4 }));
  assert.equal(r.status, "met");
  assert.equal(r.rule, "4-year degree in a related field");
});

test("degree level: a program saved before this setting accepts any level", () => {
  const saved = JSON.parse(JSON.stringify(MAC)) as Record<string, any>;
  delete saved.degree.minLevel;
  assert.equal(readConfig(saved).degree.minLevel, null);
});
