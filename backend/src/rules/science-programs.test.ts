import assert from "node:assert/strict";
import { test } from "node:test";
import { UWINDSOR_PROGRAMS } from "../config/uwindsor-programs.js";
import { SCIENCE_PROGRAMS } from "../config/uwindsor-science.js";
import { evaluate } from "./evaluate.js";
import type { Facts } from "./types.js";

const byName = (n: string) => SCIENCE_PROGRAMS.find((p) => p.config.programName === n)!.config;

test("every university program has a different name", () => {
  const names = UWINDSOR_PROGRAMS.map((p) => p.config.programName);
  assert.equal(new Set(names).size, names.length);
});

test("each science program asks for the averages the admission page publishes", () => {
  for (const p of SCIENCE_PROGRAMS) {
    const phd = /^PhD/.test(p.config.programName);
    const physicsMsc = p.config.programName.includes("Physics (MSc)");
    assert.equal(p.config.average.minPercent, physicsMsc ? 75 : phd ? 77 : 70, p.config.programName);
    assert.equal(p.config.languageTests.tests.toefl.minOverall, 83, p.config.programName);
    assert.ok((p.config.sources.english ?? []).length > 0, p.config.programName);
  }
});

test("a complete physics master's application meets every check", () => {
  const facts: Facts = {
    documents: ["transcript", "degree_certificate", "english_test", "reference_letter", "resume"],
    degree: { title: "BSc (Honours) in Physics", field: "Physics", programYears: 4, level: "bachelor", country: "India", awardedOn: "2024-05-01" },
    transcript: { average: { value: 82, scale: "percent" }, courses: [] },
    english: [{ test: "ielts", overall: 7, bands: { listening: 7, reading: 7, writing: 6.5, speaking: 7 }, testDate: "2026-10-01" }],
    letters: [{}, {}],
    intake: "Fall 2027",
  };
  const r = evaluate(byName("Master of Science in Physics (MSc)"), facts, new Date("2026-12-16"));
  assert.equal(r.summary.concern + r.summary.missing, 0, JSON.stringify(r.results.filter((x) => x.status !== "met")));
});

test("a physics master's average of 72% is below its 75% minimum", () => {
  const facts: Facts = { documents: ["transcript"], transcript: { average: { value: 72, scale: "percent" }, courses: [] }, english: [], letters: [], intake: "Fall 2027" };
  const avg = evaluate(byName("Master of Science in Physics (MSc)"), facts, new Date("2026-12-16")).results.find((x) => x.id === "average")!;
  assert.equal(avg.status, "concern");
});
