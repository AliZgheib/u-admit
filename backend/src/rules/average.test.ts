import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CONFIG, programConfigSchema, type ProgramConfig } from "../config/program-config.js";
import { evaluate } from "./evaluate.js";
import type { Course, Facts } from "./types.js";

// FR-04 (SRS v1.3) and Priyanka's TC-11 / TC-12: averages computed from the course grades when the transcript
// states none. MAC (DEFAULT_CONFIG): 70%, or 77% over the last 2 years; the latest attempt at a retake counts.
const asOf = new Date("2026-12-14");
const c = (code: string, percent: number | null, extra: Partial<Course> = {}): Course => ({
  code,
  title: code,
  percent,
  status: percent !== null && percent < 50 ? "failed" : "completed",
  ...extra,
});
const withCourses = (courses: Course[], extra: Partial<NonNullable<Facts["transcript"]>> = {}): Facts => ({
  documents: ["transcript"],
  english: [],
  letters: [],
  transcript: { courses, ...extra },
});
const average = (f: Facts, cfg: ProgramConfig = DEFAULT_CONFIG) => evaluate(cfg, f, asOf).results.find((r) => r.id === "average")!;

test("average: the transcript's own average is used when it states one", () => {
  const r = average(withCourses([c("CS101", 90), c("CS102", 90)], { average: { value: 68, scale: "percent" }, lastYearsAverage: 80 }));
  assert.equal(r.value, "68%; 80% over the last 2 years");
  assert.equal(r.notes.some((n) => n.startsWith("Computed")), false);
});

test("average: computed as a plain mean when not every course shows credits", () => {
  const r = average(withCourses([c("CS101", 70), c("CS102", 80, { credits: 3 }), c("MA101", 75)]));
  assert.equal(r.status, "met");
  assert.equal(r.value, "75% (computed)");
  assert.match(r.notes[0], /^Computed from 3 course grades, not weighted/);
  assert.match(r.notes[0], /The transcript states no overall average\.$/);
});

test("average: weighted by credits when every course shows them", () => {
  // (60 x 1 + 80 x 3) / 4 = 75, not the plain mean of 70.
  const r = average(withCourses([c("CS101", 60, { credits: 1 }), c("CS102", 80, { credits: 3 })]));
  assert.equal(r.value, "75% (computed)");
  assert.match(r.notes[0], /weighted by credits/);
});

test("average: the latest attempt at a retaken course counts, as the program's retake setting says", () => {
  const courses = [c("CS101", 40), c("CS101", 80), c("CS102", 80)];
  assert.equal(average(withCourses(courses)).value, "80% (computed)");
  const all = programConfigSchema.parse({ ...structuredClone(DEFAULT_CONFIG), mainSubject: { ...DEFAULT_CONFIG.mainSubject, retakePolicy: "all" } });
  assert.match(average(withCourses(courses), all).value, /^66\.7% \(computed\)/);
});

test("average: withdrawn, in-progress and letter-only courses are left out, and the note says so", () => {
  const r = average(withCourses([c("CS101", 72), c("CS102", null, { status: "withdrawn" }), c("CS103", null, { status: "in_progress" }), c("CS104", null)]));
  assert.equal(r.value, "72% (computed)");
  assert.match(r.notes[0], /1 course graded without a percentage is left out\./);
});

test("average: the rounded value is the one compared, so 69.96 counts as 70", () => {
  // (69.92 + 70) / 2 = 69.96, shown and compared as 70. Without the final-years route, 69.9 is simply below.
  const noRoute = programConfigSchema.parse({ ...structuredClone(DEFAULT_CONFIG), average: { ...DEFAULT_CONFIG.average, lastYearsPercent: null } });
  assert.equal(average(withCourses([c("CS101", 69.92), c("CS102", 70)]), noRoute).status, "met");
  const below = average(withCourses([c("CS101", 69.8), c("CS102", 70)]), noRoute);
  assert.equal(below.status, "concern");
  assert.equal(below.value, "69.9% (computed)");
});

test("average: below 70% overall, the last 2 years are computed from each course's year of study", () => {
  const courses = [c("CS101", 55, { year: 1 }), c("CS201", 60, { year: 2 }), c("CS301", 78, { year: 3 }), c("CS401", 80, { year: 4 })];
  const r = average(withCourses(courses));
  assert.equal(r.status, "met"); // 68.3% overall; 79% over years 3 to 4
  assert.equal(r.value, "68.3% (computed); 79% over the last 2 years (computed)");
  assert.ok(r.notes.some((n) => /^Computed from 2 course grades in years 3 to 4/.test(n)));
});

test("average: without a year on every course the last years are not computed", () => {
  const courses = [c("CS101", 55, { year: 1 }), c("CS201", 60), c("CS301", 78, { year: 3 }), c("CS401", 80, { year: 4 })];
  const r = average(withCourses(courses));
  assert.equal(r.status, "unclear");
  assert.ok(r.notes.includes("UAdmit computes it when each course has its year of study."));
});

test("average: an average over the last years typed by staff wins over the computed one", () => {
  const courses = [c("CS101", 55, { year: 1 }), c("CS201", 60, { year: 2 }), c("CS301", 78, { year: 3 }), c("CS401", 80, { year: 4 })];
  const r = average(withCourses(courses, { lastYearsAverage: 76 }));
  assert.equal(r.status, "concern");
  assert.equal(r.value, "68.3% (computed); 76% over the last 2 years");
});

test("average: a program without the final-years route does not compute it", () => {
  const msc = programConfigSchema.parse({ ...structuredClone(DEFAULT_CONFIG), average: { ...DEFAULT_CONFIG.average, lastYearsPercent: null } });
  const courses = [c("CS101", 55, { year: 1 }), c("CS401", 80, { year: 4 })];
  const r = average(withCourses(courses), msc);
  assert.equal(r.status, "concern");
  assert.equal(r.value, "67.5% (computed)");
});

test("average: a transcript with no graded course is still not found", () => {
  const r = average(withCourses([c("CS101", null, { status: "withdrawn" })]));
  assert.equal(r.status, "missing");
  assert.equal(r.value, "no average found");
});
