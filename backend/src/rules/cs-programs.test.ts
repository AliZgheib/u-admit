import test from "node:test";
import assert from "node:assert/strict";
import { programConfigSchema, type ProgramConfig } from "../config/program-config.js";
import { MSC_CS, PHD_CS } from "../config/uwindsor-programs.js";
import { evaluate } from "./evaluate.js";
import type { Course, EnglishResult, Facts } from "./types.js";

// The two other graduate programs of the School of Computer Science at the University of Windsor. Their
// settings, with a source for each value, are in config/uwindsor-programs.ts. These tests show the settings
// give the results the published rules call for.

const asOf = new Date("2026-12-13");
// Courses with the same code count as attempts of one course, so each gets its own.
const course = (code: string, title: string, percent: number, status: Course["status"] = "completed"): Course => ({ code, title, percent, status });
const ielts = (bands: [number, number, number, number], overall = 7): EnglishResult => ({
  test: "ielts",
  overall,
  bands: { listening: bands[0], reading: bands[1], writing: bands[2], speaking: bands[3] },
  testDate: "2026-08-01",
});
const coreCourses = [
  course("CS301", "Design and Analysis of Algorithms", 72),
  course("CS330", "Operating Systems Fundamentals", 68),
  course("CS315", "Database Systems", 75),
  course("CS214", "Principles of Programming Languages", 71),
  course("MATH120", "Discrete Mathematics I", 80),
];

// An applicant who meets every published MSc requirement.
const mscApplicant: Facts = {
  documents: ["transcript", "degree_certificate", "statement", "english_test", "reference_letter", "resume"],
  degree: { title: "Bachelor of Science (Honours)", field: "Computer Science", programYears: 4, country: "India", awardedOn: "2025-06-01" },
  transcript: { average: { value: 74, scale: "percent" }, courses: coreCourses },
  english: [ielts([7, 7, 6, 7.5])],
  statement: { wordCount: 480 },
  letters: [{}, {}],
  intake: "Fall 2027",
};

// An applicant who meets every published PhD requirement.
const phdApplicant: Facts = {
  ...mscApplicant,
  degree: { title: "Master of Science", field: "Computer Science", level: "master", country: "India", awardedOn: "2026-05-01" },
  transcript: { average: { value: 82, scale: "percent" }, courses: [] },
  letters: [{}, {}, {}],
};

const evaluateWith = (c: ProgramConfig, f: Facts) => evaluate(c, f, asOf).results;
const row = (c: ProgramConfig, f: Facts, id: string) => evaluateWith(c, f).find((r) => r.id === id);

test("school programs: both settings are valid and named", () => {
  for (const c of [MSC_CS, PHD_CS]) assert.deepEqual(programConfigSchema.parse(c), c);
  assert.equal(MSC_CS.programName, "Master of Science in Computer Science (MSc)");
  assert.equal(PHD_CS.programName, "PhD in Computer Science");
});

test("MSc: an applicant who meets every published requirement gets no flag", () => {
  const results = evaluateWith(MSC_CS, mscApplicant);
  assert.deepEqual(results.filter((r) => r.status !== "met").map((r) => r.id), []);
  for (const id of ["degree", "average", "required_subjects", "english", "letters", "statement", "doc_resume"]) {
    assert.ok(results.some((r) => r.id === id), id);
  }
});

test("MSc: an overall average below 70% is flagged, with no second route", () => {
  const f = { ...mscApplicant, transcript: { ...mscApplicant.transcript!, average: { value: 68, scale: "percent" as const } } };
  const average = row(MSC_CS, f, "average");
  assert.equal(average?.status, "concern");
  assert.equal(average?.rule, "Average of at least 70%");
});

test("MSc: a missing core subject is flagged for the reviewer by name", () => {
  const f = { ...mscApplicant, transcript: { ...mscApplicant.transcript!, courses: coreCourses.filter((c) => !c.title.startsWith("Operating")) } };
  const subjects = row(MSC_CS, f, "required_subjects");
  assert.equal(subjects?.status, "concern");
  assert.deepEqual(subjects?.notes, ["Not found: Operating Systems"]);
});

test("MSc: a 3-year degree is flagged", () => {
  const f = { ...mscApplicant, degree: { ...mscApplicant.degree!, programYears: 3 } };
  assert.equal(row(MSC_CS, f, "degree")?.status, "concern");
});

test("MSc: the MAC grade checks (low grades, backlogs) do not run, since no MSc page states them", () => {
  const failing = { ...mscApplicant, transcript: { ...mscApplicant.transcript!, courses: [...coreCourses, course("CS440", "Compilers", 30, "failed")] } };
  const ids = evaluateWith(MSC_CS, failing).map((r) => r.id);
  assert.ok(!ids.includes("main_subject_grades"));
  assert.ok(!ids.includes("failed_courses"));
});

test("MSc: a recent Canadian degree replaces the English test, as W2 says for every graduate program", () => {
  const f: Facts = { ...mscApplicant, documents: mscApplicant.documents.filter((d) => d !== "english_test"), english: [], degree: { ...mscApplicant.degree!, country: "Canada" } };
  assert.equal(row(MSC_CS, f, "english")?.status, "met");
  assert.equal(row(MSC_CS, f, "doc_english_test"), undefined);
});

test("PhD: an applicant who meets every published requirement gets no flag", () => {
  const results = evaluateWith(PHD_CS, phdApplicant);
  assert.deepEqual(results.filter((r) => r.status !== "met").map((r) => r.id), []);
  assert.equal(row(PHD_CS, phdApplicant, "degree")?.rule, "Master's degree in a related field");
});

test("PhD: three letters are needed", () => {
  assert.equal(row(PHD_CS, { ...phdApplicant, letters: [{}, {}] }, "letters")?.status, "concern");
  assert.equal(row(PHD_CS, phdApplicant, "letters")?.status, "met");
});

test("PhD: the average must be at least 77%", () => {
  const withAverage = (value: number): Facts => ({ ...phdApplicant, transcript: { average: { value, scale: "percent" }, courses: [] } });
  assert.equal(row(PHD_CS, withAverage(75), "average")?.status, "concern");
  assert.equal(row(PHD_CS, withAverage(77), "average")?.status, "met");
});

test("PhD: a master's in another field is flagged for the admissions committee's discretion", () => {
  const f = { ...phdApplicant, degree: { ...phdApplicant.degree!, field: "Information Systems" } };
  assert.equal(row(PHD_CS, f, "degree")?.status, "concern");
});

test("both: two IELTS parts at 6.0 are flagged", () => {
  for (const [c, f] of [[MSC_CS, mscApplicant], [PHD_CS, phdApplicant]] as const) {
    assert.equal(row(c, { ...f, english: [ielts([6, 6, 7.5, 7.5])] }, "english")?.status, "concern", c.programName);
  }
});

test("both: a 2026 TOEFL of 4.5 on the 1 to 6 scale is met, 4.0 is flagged", () => {
  const toefl = (overall: number): EnglishResult => ({ test: "toefl_2026", overall, testDate: "2026-03-10" });
  for (const [c, f] of [[MSC_CS, mscApplicant], [PHD_CS, phdApplicant]] as const) {
    assert.equal(row(c, { ...f, english: [toefl(4.5)] }, "english")?.status, "met", c.programName);
    assert.equal(row(c, { ...f, english: [toefl(4)] }, "english")?.status, "concern", c.programName);
  }
});

test("PhD: a bachelor's is flagged for review, since the calendar allows one only in exceptional cases", () => {
  const f = { ...phdApplicant, degree: { ...mscApplicant.degree!, level: "bachelor" as const } };
  const degree = row(PHD_CS, f, "degree");
  assert.equal(degree?.status, "concern");
  assert.deepEqual(degree?.notes, ["A bachelor's degree; the program asks for a master's."]);
});
