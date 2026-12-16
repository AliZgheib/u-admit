import assert from "node:assert/strict";
import { test } from "node:test";
import { flaggedTopics } from "./flag-topics.js";
import type { RuleResult } from "./types.js";

const r = (id: string, label: string, status: RuleResult["status"], required = true): RuleResult => ({ id, label, rule: "", required, status, value: "", notes: [] });

test("a missing English test file and a missing score are one English flag", () => {
  const out = flaggedTopics([r("doc_english_test", "English test result", "missing"), r("english", "English proficiency", "missing")]);
  assert.deepEqual(out, [{ key: "english", label: "English proficiency", status: "missing" }]);
});

test("a topic takes its worst status", () => {
  const out = flaggedTopics([r("doc_statement", "Statement of interest", "missing"), r("statement", "Statement of interest", "concern")]);
  assert.equal(out.length, 1);
  assert.equal(out[0].status, "concern");
});

test("met and optional checks flag nothing, and other checks keep their own topic", () => {
  const out = flaggedTopics([r("doc_resume", "Resume", "met"), r("doc_identity", "Identity document", "missing", false), r("failed_courses", "Backlogs", "concern")]);
  assert.deepEqual(out, [{ key: "failed_courses", label: "Backlogs", status: "concern" }]);
});

test("the transcript file and the average are one topic, apart from main subject grades", () => {
  const out = flaggedTopics([r("doc_transcript", "Transcript", "missing"), r("average", "Academic average", "unclear"), r("main_subject_grades", "Main subject grades", "concern")]);
  assert.deepEqual(out.map((o) => o.key).sort(), ["main_subject_grades", "transcript"]);
});
