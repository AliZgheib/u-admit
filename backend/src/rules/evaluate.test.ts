import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, programConfigSchema, readConfig, type ProgramConfig } from "../config/program-config.js";
import { evaluate } from "./evaluate.js";
import type { Course, Facts } from "./types.js";

// Invented applicant. It copies the kinds of cases a real foreign transcript has:
// a failed course that was retaken, a withdrawn course, core courses not taken,
// and two English tests where only one passes.
const course = (code: string, title: string, percent: number | null, status: Course["status"] = "completed"): Course => ({ code, title, percent, status });

const facts: Facts = {
  documents: ["transcript", "degree_certificate", "statement", "english_test", "reference_letter", "resume"],
  degree: { title: "Bachelor of Science", field: "Computer Science", programYears: 4 },
  transcript: {
    average: { value: 3.37, scale: "gpa4" },
    courses: [
      course("CSCI250", "Introduction to Programming", null, "withdrawn"),
      course("CSCI300", "Intermediate Programming with Objects", 55, "failed"),
      course("CSCI300L", "Intermediate Programming Lab", 60),
      course("CSCI300", "Intermediate Programming with Objects", 93),
      course("CSCI335", "Database Systems", 80),
      course("CSCI350", "Data Structures", 78),
      course("CSCI440", "Algorithms", 93),
      course("CSCI465", "Operating Systems", 98),
      course("CSCI380", "Software Engineering", 82),
      course("MATH260", "Discrete Mathematics", 90),
      course("CSCI385", "Digital Logic", 95),
    ],
  },
  english: [
    { test: "ielts", overall: 7.0, bands: { listening: 8.5, reading: 6.5, writing: 6.5, speaking: 7.0 }, testDate: "2026-05-06" },
    { test: "duolingo", overall: 130, testDate: "2026-04-30" },
  ],
  statement: { wordCount: 640 },
  letters: [{}, {}],
  intake: "Fall 2027",
};

const asOf = new Date("2026-12-11");
const get = (e: ReturnType<typeof evaluate>, id: string) => e.results.find((r) => r.id === id)!;
const withCfg = (patch: (c: ProgramConfig) => void): ProgramConfig => {
  const c = structuredClone(DEFAULT_CONFIG);
  patch(c);
  return programConfigSchema.parse(c);
};

test("default settings are valid", () => {
  programConfigSchema.parse(DEFAULT_CONFIG);
});

test("average: a GPA of 3.37 meets the default 4.0 equivalent of 3.0", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, facts, asOf), "average").status, "met");
});

test("average: raising the 4.0 equivalent to 3.5 flags a GPA of 3.37", () => {
  const e = evaluate(withCfg((c) => { c.average.minGpa4 = 3.5; c.average.lastYearsPercent = null; }), facts, asOf);
  assert.equal(get(e, "average").status, "concern");
});

test("degree: a related field with no stated length is not assumed to be long enough", () => {
  const f: Facts = { ...facts, degree: { title: "Bachelor of Science", field: "Computer Science" } };
  const r = get(evaluate(DEFAULT_CONFIG, f, asOf), "degree");
  assert.equal(r.status, "unclear");
  assert.match(r.value, /length not stated/);
  assert.doesNotMatch(r.value, /Computer Science, Computer Science/);
});

test("average: a percentage is compared with the percentage minimum", () => {
  const f: Facts = { ...facts, transcript: { ...facts.transcript!, average: { value: 68, scale: "percent" } } };
  assert.equal(get(evaluate(withCfg((c) => (c.average.lastYearsPercent = null)), f, asOf), "average").status, "concern");
  assert.equal(get(evaluate(withCfg((c) => (c.average.minPercent = 65)), f, asOf), "average").status, "met");
});

// The second route: "a minimum major average of 70% or an average of 77% or better in the last N years".
const averages = (overall: number, lastN?: number): Facts => ({
  ...facts,
  transcript: { ...facts.transcript!, average: { value: overall, scale: "percent" }, lastYearsAverage: lastN },
});

test("average: 72% overall is met without the final years", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, averages(72), asOf), "average").status, "met");
});

test("average: 68% overall with 79% over the final years is met through the second route", () => {
  const r = get(evaluate(DEFAULT_CONFIG, averages(68, 79), asOf), "average");
  assert.equal(r.status, "met");
  assert.match(r.notes.join(" "), /the last \d years \(at least 77%\)/);
});

test("average: 68% overall with the final years not entered needs review", () => {
  const r = get(evaluate(DEFAULT_CONFIG, averages(68), asOf), "average");
  assert.equal(r.status, "unclear");
  assert.match(r.notes.join(" "), /Enter the average over the last \d years/);
});

test("average: 68% overall and 75% over the final years is below both routes", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, averages(68, 75), asOf), "average").status, "concern");
});

test("average: the second route covers the number of final years the program sets", () => {
  const twoYears = withCfg((c) => (c.average.lastYears = 2));
  const r = get(evaluate(twoYears, averages(68, 79), asOf), "average");
  assert.equal(r.rule, "Average of at least 70%, or at least 77% over the last 2 years");
  assert.equal(r.value, "68%; 79% over the last 2 years");
  assert.match(get(evaluate(withCfg((c) => (c.average.lastYears = 1)), averages(68), asOf), "average").notes.join(" "), /over the last year to check/);
});

test("average: a program saved with the old three-year setting keeps three years", () => {
  const saved = JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as Record<string, any>;
  saved.average = { minPercent: 70, minGpa4: 3, lastThreeYearsPercent: 77 };
  const read = readConfig(saved);
  assert.deepEqual(read.average, { minPercent: 70, minGpa4: 3, lastYearsPercent: 77, lastYears: 3 });
  assert.match(get(evaluate(read, averages(68, 79), asOf), "average").rule, /77% over the last 3 years$/);
});

// With graded courses the average is computed instead (average.test.ts), so this transcript has none.
test("average: no average stated and no graded course is missing", () => {
  const f: Facts = { ...facts, transcript: { average: undefined, courses: [course("CSCI250", "Introduction to Programming", null, "withdrawn")] } };
  assert.equal(get(evaluate(DEFAULT_CONFIG, f, asOf), "average").status, "missing");
});

test("cs grades: latest attempt counts, so the retaken fail is not counted", () => {
  const r = get(evaluate(DEFAULT_CONFIG, facts, asOf), "main_subject_grades");
  assert.equal(r.status, "met");
  assert.match(r.value, /^1 of \d+ below 70%/); // only the 60% lab remains
});

test("cs grades: counting every attempt finds the earlier fail too", () => {
  const e = evaluate(withCfg((c) => (c.mainSubject.retakePolicy = "all")), facts, asOf);
  assert.match(get(e, "main_subject_grades").value, /^2 of \d+ below 70%/);
});

test("cs grades: a stricter limit of zero flags it", () => {
  const e = evaluate(withCfg((c) => (c.mainSubject.maxLowGrades = 0)), facts, asOf);
  assert.equal(get(e, "main_subject_grades").status, "concern");
});

// The general admissions page: no test after a degree "within the past two years" in Canada or a listed country.
const graduate = (country: string, awardedOn?: string): Facts => ({
  ...facts,
  documents: facts.documents.filter((d) => d !== "english_test"),
  english: [],
  degree: { ...facts.degree!, country, awardedOn },
});

test("exemption: a 2026 degree from Canada needs no test and no test document", () => {
  const e = evaluate(DEFAULT_CONFIG, graduate("Canada", "2026-05-01"), asOf);
  assert.equal(get(e, "english").status, "met");
  assert.match(get(e, "english").value, /No test needed: degree from Canada/);
  assert.equal(e.results.find((r) => r.id === "doc_english_test"), undefined);
});

test("exemption: country names are matched without case or punctuation", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, graduate("usa", "2026-05-01"), asOf), "english").status, "met");
  assert.equal(get(evaluate(DEFAULT_CONFIG, graduate("St Kitts and Nevis", "2026-05-01"), asOf), "english").status, "met");
});

test("exemption: a degree from a country not on the list still needs a test", () => {
  const e = evaluate(DEFAULT_CONFIG, graduate("India", "2026-05-01"), asOf);
  assert.equal(get(e, "english").status, "missing");
  assert.equal(get(e, "doc_english_test").status, "missing");
});

test("exemption: a Canadian degree from 2022 is too old", () => {
  const r = get(evaluate(DEFAULT_CONFIG, graduate("Canada", "2022-06-01"), asOf), "english");
  assert.equal(r.status, "missing");
  assert.match(r.notes.join(" "), /more than 2 years ago/);
});

test("exemption: Malta counts only if the degree was taught in English, so it needs review", () => {
  const r = get(evaluate(DEFAULT_CONFIG, graduate("Malta", "2026-05-01"), asOf), "english");
  assert.equal(r.status, "unclear");
  assert.match(r.notes.join(" "), /only if it was taught in English/);
});

test("exemption: a listed country with no award date needs review", () => {
  const r = get(evaluate(DEFAULT_CONFIG, graduate("Canada"), asOf), "english");
  assert.equal(r.status, "unclear");
  assert.match(r.notes.join(" "), /Enter the date it was awarded/);
});

test("exemption: a program saved before the exemption has none", () => {
  const saved = structuredClone(DEFAULT_CONFIG);
  Reflect.deleteProperty(saved.languageTests, "exemption");
  assert.equal(get(evaluate(readConfig(saved), graduate("Canada", "2026-05-01"), asOf), "english").status, "missing");
});

// W1: "applicants with 2 or more backlogs in computer science core courses will not be admitted".
const withCourses = (...extra: Course[]): Facts => ({ ...facts, transcript: { ...facts.transcript!, courses: [...facts.transcript!.courses, ...extra] } });

test("backlogs: a failed course passed later is not a backlog", () => {
  const r = get(evaluate(DEFAULT_CONFIG, facts, asOf), "failed_courses");
  assert.equal(r.status, "met");
  assert.equal(r.value, "0 not passed later");
});

test("backlogs: two failed courses never passed are over the limit of one", () => {
  const r = get(evaluate(DEFAULT_CONFIG, withCourses(course("CSCI420", "Networks", 45, "failed"), course("CSCI430", "Compilers", 50, "failed")), asOf), "failed_courses");
  assert.equal(r.status, "concern");
  assert.deepEqual(r.notes, ["CSCI420 Networks: 45%", "CSCI430 Compilers: 50%"]);
});

test("backlogs: a withdrawn retake does not clear a fail, a failed course outside the main subject is not counted", () => {
  const f = withCourses(course("CSCI420", "Networks", 45, "failed"), course("CSCI420", "Networks", null, "withdrawn"), course("HIST101", "World History", 40, "failed"));
  const r = get(evaluate(DEFAULT_CONFIG, f, asOf), "failed_courses");
  assert.equal(r.status, "met");
  assert.equal(r.value, "1 not passed later");
});

// A transcript with no main-subject grades (for example another document uploaded as a transcript) shows no
// backlog because nothing was read, so it must not appear met.
test("backlogs: a transcript with no courses is not found, not met", () => {
  const r = get(evaluate(DEFAULT_CONFIG, { ...facts, transcript: { courses: [] } }, asOf), "failed_courses");
  assert.equal(r.status, "missing");
  assert.equal(r.value, "no grades found in the main subject");
});

test("backlogs: courses only outside the main subject are not found, not met", () => {
  const r = get(evaluate(DEFAULT_CONFIG, { ...facts, transcript: { courses: [course("HIST101", "World History", 40, "failed")] } }, asOf), "failed_courses");
  assert.equal(r.status, "missing");
});

test("backlogs: a program saved before this check does not run it", () => {
  const saved = structuredClone(DEFAULT_CONFIG);
  Reflect.deleteProperty(saved, "failedCourses");
  assert.equal(evaluate(readConfig(saved), facts, asOf).results.find((r) => r.id === "failed_courses"), undefined);
});

// MAC asks for no subjects (the calendar only "strongly encourages" a background), so these tests set up
// eight, as an admin could for another program.
const EIGHT_SUBJECTS: ProgramConfig["requiredSubjects"] = {
  minPercent: 60,
  maxMissing: 2,
  subjects: [
    { id: "discrete", label: "Discrete Structures", keywords: ["discrete"] },
    { id: "data_structures", label: "Data Structures", keywords: ["data structures"] },
    { id: "algorithms", label: "Algorithms", keywords: ["algorithms"] },
    { id: "formal_languages", label: "Formal Languages", keywords: ["formal languages", "theory of computation", "automata"] },
    { id: "databases", label: "Databases", keywords: ["database"] },
    { id: "computer_architecture", label: "Computer Architecture", keywords: ["computer architecture", "computer organization"] },
    { id: "operating_systems", label: "Operating Systems", keywords: ["operating system"] },
    { id: "software_engineering", label: "Software Engineering", keywords: ["software engineering", "software development"] },
  ],
};
const withSubjects = (patch: (c: ProgramConfig) => void = () => {}) => withCfg((c) => { c.requiredSubjects = structuredClone(EIGHT_SUBJECTS); patch(c); });

test("core courses: two subjects not taken is within a limit of two", () => {
  const r = get(evaluate(withSubjects(), facts, asOf), "required_subjects");
  assert.equal(r.status, "met");
  assert.equal(r.value, "6 of 8 found");
  assert.match(r.notes.join(" "), /Formal Languages/);
  assert.match(r.notes.join(" "), /Computer Architecture/);
});

test("core courses: allowing none missing flags it", () => {
  const e = evaluate(withSubjects((c) => (c.requiredSubjects.maxMissing = 0)), facts, asOf);
  assert.equal(get(e, "required_subjects").status, "concern");
});

test("core courses: MAC checks no required subjects, following the calendar", () => {
  assert.equal(evaluate(DEFAULT_CONFIG, facts, asOf).results.find((r) => r.id === "required_subjects"), undefined);
});

test("average: MAC's second route covers the last 2 years, as the calendar says", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, averages(68, 79), asOf), "average").rule, "Average of at least 70%, or at least 77% over the last 2 years");
});

test("english: IELTS 7.0 with bands at 6.5 meets 6.5 with no part below 6.0", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, facts, asOf), "english").status, "met");
});

test("english: a per-part minimum of 7.0 fails IELTS but Duolingo still passes", () => {
  const e = evaluate(withCfg((c) => (c.languageTests.tests.ielts.minBand = 7.0)), facts, asOf);
  const r = get(e, "english");
  assert.equal(r.status, "met");
  assert.match(r.notes.join(" "), /below 7/);
});

test("english: with Duolingo switched off and a strict IELTS, it is flagged", () => {
  const e = evaluate(
    withCfg((c) => {
      c.languageTests.tests.ielts.minBand = 7.0;
      c.languageTests.tests.duolingo.enabled = false;
    }),
    facts,
    asOf,
  );
  assert.equal(get(e, "english").status, "concern");
});

// W1 and W3: IELTS 6.5 "and no more than one band score of 6.0".
const ielts = (bands: [number, number, number, number], overall: number): Facts => ({
  ...facts,
  english: [{ test: "ielts", overall, bands: { listening: bands[0], reading: bands[1], writing: bands[2], speaking: bands[3] }, testDate: "2026-05-06" }],
});

test("english: two IELTS parts at 6.0 fail even with a 7.0 overall", () => {
  const r = get(evaluate(DEFAULT_CONFIG, ielts([6.0, 6.0, 7.5, 7.5], 7.0), asOf), "english");
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /2 parts at 6 \(listening, reading\); at most 1 allowed/);
});

test("english: one IELTS part at 6.0 passes", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, ielts([6.0, 6.5, 7.0, 7.0], 6.5), asOf), "english").status, "met");
});

test("english: with no limit on parts at the minimum, two at 6.0 pass", () => {
  const e = evaluate(withCfg((c) => (c.languageTests.tests.ielts.maxAtMin = null)), ielts([6.0, 6.0, 7.5, 7.5], 7.0), asOf);
  assert.equal(get(e, "english").status, "met");
});

const pearson = (overall: number): Facts => ({ ...facts, english: [{ test: "pearson", overall, testDate: "2026-05-06" }] });

test("english: Pearson 66 meets the minimum of 65", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, pearson(66), asOf), "english").status, "met");
});

test("english: Pearson 60 is below 65", () => {
  const r = get(evaluate(DEFAULT_CONFIG, pearson(60), asOf), "english");
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /Pearson overall 60 is below 65/);
});

test("english: a program saved before Pearson was added does not accept it", () => {
  const saved = structuredClone(DEFAULT_CONFIG);
  Reflect.deleteProperty(saved.languageTests.tests, "pearson");
  const r = get(evaluate(readConfig(saved), pearson(70), asOf), "english");
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /Pearson is not an accepted test/);
});

test("settings: a program saved before a setting existed gets the default, which changes nothing", () => {
  const saved = structuredClone(DEFAULT_CONFIG);
  Reflect.deleteProperty(saved.languageTests.tests.ielts, "maxAtMin");
  assert.equal(readConfig(saved).languageTests.tests.ielts.maxAtMin, null);
});

test("english: with the term-start check off, results older than the allowed age today are not accepted", () => {
  const e = evaluate(withCfg((c) => (c.languageTests.validAtTermStart = false)), facts, new Date("2029-01-01"));
  assert.equal(get(e, "english").status, "concern");
});

// The general admissions page: "Tests must be valid at the beginning of the term".
test("english: a result valid today but older than 24 months when Fall 2028 starts is not accepted", () => {
  const r = get(evaluate(DEFAULT_CONFIG, { ...facts, intake: "Fall 2028" }, asOf), "english");
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /IELTS from 2026-05-06 will be older than 24 months when Fall 2028 starts/);
});

test("english: the same result is accepted for Winter 2027", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, { ...facts, intake: "Winter 2027" }, asOf), "english").status, "met");
});

test("english: with no intake, a passing result needs review", () => {
  const r = get(evaluate(DEFAULT_CONFIG, { ...facts, intake: undefined }, asOf), "english");
  assert.equal(r.status, "unclear");
  assert.match(r.notes.join(" "), /Set the intake/);
});

test("settings: a program saved before the term-start check measures to today, as before", () => {
  const saved = structuredClone(DEFAULT_CONFIG);
  Reflect.deleteProperty(saved.languageTests, "validAtTermStart");
  Reflect.deleteProperty(saved, "termStartMonth");
  const cfg = readConfig(saved);
  assert.equal(cfg.languageTests.validAtTermStart, false);
  assert.deepEqual(cfg.termStartMonth, { winter: 1, summer: 5, fall: 9 });
  assert.equal(get(evaluate(cfg, { ...facts, intake: undefined }, asOf), "english").status, "met");
});

test("english: no result at all is missing", () => {
  const e = evaluate(DEFAULT_CONFIG, { ...facts, english: [] }, asOf);
  assert.equal(get(e, "english").status, "missing");
});

test("degree: a 4-year related degree meets the rule, and asking for 5 years flags it", () => {
  assert.equal(get(evaluate(DEFAULT_CONFIG, facts, asOf), "degree").status, "met");
  const r = get(evaluate(withCfg((c) => (c.degree.minYears = 5)), facts, asOf), "degree");
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /below the 5 required/);
});

test("statement: uploaded without a count is met unless a length is required", () => {
  const f: Facts = { ...facts, statement: {} };
  assert.equal(get(evaluate(DEFAULT_CONFIG, f, asOf), "statement").status, "met");
  const strict = get(evaluate(withCfg((c) => (c.statement.minWords = 500)), f, asOf), "statement");
  assert.equal(strict.status, "unclear");
  assert.match(strict.notes.join(" "), /word count/);
});

test("letters: asking for three flags two, asking for two is met", () => {
  assert.equal(get(evaluate(withCfg((c) => (c.letters.minCount = 3)), facts, asOf), "letters").status, "concern");
  assert.equal(get(evaluate(DEFAULT_CONFIG, facts, asOf), "letters").status, "met");
});

test("documents: a missing required document is reported, an optional one is not", () => {
  const e = evaluate(DEFAULT_CONFIG, { ...facts, documents: ["transcript", "statement", "english_test", "reference_letter"] }, asOf);
  assert.equal(get(e, "doc_degree_certificate").status, "missing");
  assert.equal(get(e, "doc_resume").status, "missing"); // the MAC page asks for a resume
  assert.equal(e.results.find((r) => r.id === "doc_identity"), undefined);
});

test("english: TOEFL 100 with one part at 22 is below the 23 per part", () => {
  // Taken before 21 January 2026, so the report is on the 0 to 120 scale.
  const f: Facts = { ...facts, english: [{ test: "toefl", overall: 100, bands: { listening: 22, reading: 26, writing: 25, speaking: 27 }, testDate: "2025-11-06" }] };
  const r = get(evaluate(DEFAULT_CONFIG, f, asOf), "english");
  assert.equal(r.status, "concern");
  assert.match(r.notes.join(" "), /listening 22 below 23/);
});

test("documents: switching a document off removes it from the checklist", () => {
  const e = evaluate(withCfg((c) => (c.documents.degree_certificate = "off")), { ...facts, documents: ["transcript"] }, asOf);
  assert.equal(e.results.find((r) => r.id === "doc_degree_certificate"), undefined);
});

test("settings: an invalid value is rejected", () => {
  assert.throws(() => programConfigSchema.parse({ ...DEFAULT_CONFIG, letters: { minCount: 9 } }));
});

test("names: no check when nothing was read", () => {
  assert.equal(evaluate(DEFAULT_CONFIG, facts, asOf).results.find((r) => r.id === "names"), undefined);
});

test("names: matching names pass", () => {
  const f = { ...facts, documentNames: [{ type: "english_test" as const, filename: "ielts.pdf", holderName: "ALI ZGHEIB", status: "match" as const }] };
  const r = get(evaluate(DEFAULT_CONFIG, f, asOf), "names");
  assert.equal(r.status, "met");
  assert.match(r.value, /1 document/);
});

test("names: a different name needs review and names the file", () => {
  const f = { ...facts, documentNames: [{ type: "english_test" as const, filename: "ielts.pdf", holderName: "Priya Shah", status: "mismatch" as const }] };
  const r = get(evaluate(DEFAULT_CONFIG, f, asOf), "names");
  assert.equal(r.status, "concern");
  assert.match(r.notes[0], /ielts\.pdf\): Priya Shah/);
});

test("names: a document with no readable name needs review", () => {
  const f = { ...facts, documentNames: [{ type: "transcript" as const, filename: "t.pdf", holderName: null, status: "unknown" as const }] };
  assert.equal(get(evaluate(DEFAULT_CONFIG, f, asOf), "names").status, "unclear");
});
