import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, NEW_PROGRAM_CONFIG, programConfigSchema, type ProgramConfig } from "../config/program-config.js";
import { evaluate } from "./evaluate.js";
import type { Course, EnglishResult, Facts } from "./types.js";

// The two other graduate programs of the School of Computer Science at the University of Windsor, set up
// from the starting settings an admin gets for a new program. The Graduate Calendar, Winter 2027 (W6) is the
// reference. Where it is silent, the program's own page (W4 the MSc, W5 the PhD) and the admission page for
// all graduate programs (W2) fill the gap. docs/programs.md lists the sources. A value no source states is
// marked "assumption". These are the values to enter on the Programs page, and the tests show the settings
// can express them.

const program = (name: string, set: (c: ProgramConfig) => void): ProgramConfig => {
  const c = structuredClone(NEW_PROGRAM_CONFIG);
  c.programName = name;
  set(c);
  return programConfigSchema.parse(c);
};

// The English rules for every Computer Science graduate program, and W2's rules for test age and exemption.
const graduateLanguageRules = (c: ProgramConfig) => {
  c.languageTests.maxAgeMonths = 24; // W2: "valid for 2 years from the date the test was taken"
  c.languageTests.validAtTermStart = true; // W2: "valid at the beginning of the term"
  c.languageTests.exemption = structuredClone(DEFAULT_CONFIG.languageTests.exemption); // W2's list, as entered for MAC
  // W6: "IELTS overall score of 6.5 ..., with no more than one band scores of 6.0, and no band score below 6.0"
  c.languageTests.tests.ielts = { enabled: true, minOverall: 6.5, minBand: 6, maxAtMin: 1 };
  // W6: "(or TOEFL of 4.5 or equivalent)", the 1 to 6 scale. Tests taken before 21 Jan 2026 keep the old
  // minimums (ETS), which W4 and W5 give: "IBT-92 (a minimum of 23 in each band)".
  c.languageTests.tests.toefl_2026 = { enabled: true, minOverall: 4.5, minBand: null, maxAtMin: null };
  c.languageTests.tests.toefl = { enabled: true, minOverall: 92, minBand: 23, maxAtMin: null };
  c.languageTests.tests.pearson = { enabled: true, minOverall: 65, minBand: null, maxAtMin: null }; // W4, W5: "Minimum Pearson: 65"
  // W2 also accepts Duolingo, but no source gives a minimum for these programs, so it stays off.
};

const MSC_CS: ProgramConfig = program("Master of Science in Computer Science (MSc)", (c) => {
  c.documents.transcript = "required"; // W6: "transcripts of all undergraduate and graduate work"
  c.documents.degree_certificate = "required"; // assumption, as for MAC: the degree is checked from it
  c.documents.statement = "required"; // W4: "MSc Study Plan/Research Statement Form"
  c.documents.english_test = "required"; // W6, unless exempt under W2
  c.documents.reference_letter = "required"; // W4: "Two academic referee assessments."
  c.documents.resume = "required"; // W4: "Resume or Curriculum Vitae."
  c.degree = { minYears: 4, relatedFields: ["computer science"], minLevel: null }; // W6: "minimum 4-year BSc (Honours) degree Computer science or equivalent"
  c.average = { minPercent: 70, minGpa4: 3.0, lastYearsPercent: null, lastYears: 3 }; // W6: "overall average of at least 70%". GPA: assumption, as for MAC
  // W6: the core courses "include Design and Analysis of Algorithms , Operating Systems, Database Systems,
  // Principles of Programming Languages, and Discrete Mathematics". An applicant lacking one "may be admitted
  // with course conditions", so any missing subject is flagged for the reviewer, not counted as a fail.
  c.requiredSubjects = {
    minPercent: 50, // assumption: a pass. W6 states no grade
    maxMissing: 0,
    subjects: [
      { id: "algorithms", label: "Design and Analysis of Algorithms", keywords: ["algorithm"] },
      { id: "operating_systems", label: "Operating Systems", keywords: ["operating system"] },
      { id: "databases", label: "Database Systems", keywords: ["database"] },
      { id: "programming_languages", label: "Principles of Programming Languages", keywords: ["programming language"] },
      { id: "discrete", label: "Discrete Mathematics", keywords: ["discrete"] },
    ],
  };
  graduateLanguageRules(c);
  c.letters.minCount = 2; // W4
});

const PHD_CS: ProgramConfig = program("PhD in Computer Science", (c) => {
  c.documents.transcript = "required"; // W6
  c.documents.degree_certificate = "required"; // assumption: the master's degree is checked from it
  c.documents.statement = "required"; // W5: "PhD Research Statement Form"
  c.documents.english_test = "required"; // W6, unless exempt under W2
  c.documents.reference_letter = "required"; // W5: "Three academic referee assessments."
  c.documents.resume = "required"; // W5: "Resume or Curriculum Vitae which includes a list of publications"
  // W6: "applicants must have completed a master's degree in computer science or a closely related field".
  // The PhD rules allow "in exceptional cases, a four-year Bachelor's degree", and other fields are "at the
  // discretion of the Admissions Committee": both show as a flag for the reviewer. A master's has no stated length.
  c.degree = { minYears: 0, relatedFields: ["computer science"], minLevel: "master" };
  // W6 (PhD rules): "with a minimum average of 77% (or equivalent)"; W2 agrees. W6 pairs 77% with B+; 3.3 for
  // a B+ is an assumption to confirm.
  c.average = { minPercent: 77, minGpa4: 3.3, lastYearsPercent: null, lastYears: 3 };
  graduateLanguageRules(c);
  c.letters.minCount = 3; // W5
});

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
