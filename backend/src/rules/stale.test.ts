import test from "node:test";
import assert from "node:assert/strict";
import { changedSince } from "./stale.js";
import type { Facts } from "./types.js";

// Priyanka's test (13 Dec): a transcript uploaded after the last evaluation, and the results page still
// said the names matched. These tests cover telling such results apart from current ones.
const evaluated: Facts = {
  documents: ["english_test", "transcript"],
  english: [{ test: "ielts", overall: 7, testDate: "2025-11-15" }],
  letters: [],
  intake: "Fall 2027",
  documentNames: [
    { type: "english_test", filename: "ielts.pdf", holderName: "Jane Doe", status: "match" },
    { type: "transcript", filename: "transcript.pdf", holderName: "Jane Doe", status: "match" },
  ],
};
const snapshot = { factsSnapshot: evaluated, programVersion: 3 };

test("stale: the same facts in another order are not a change", () => {
  const reordered: Facts = {
    intake: "Fall 2027",
    letters: [],
    documentNames: [...evaluated.documentNames!].reverse(),
    english: evaluated.english,
    documents: ["transcript", "english_test"],
    statement: undefined,
  };
  assert.deepEqual(changedSince(snapshot, reordered, 3), { facts: false, settings: false });
});

test("stale: a new document is a change", () => {
  const now: Facts = { ...evaluated, documents: [...evaluated.documents, "degree_certificate"] };
  assert.equal(changedSince(snapshot, now, 3).facts, true);
});

test("stale: a newly read name on a document is a change", () => {
  const now: Facts = {
    ...evaluated,
    documentNames: [...evaluated.documentNames!, { type: "transcript", filename: "other.pdf", holderName: "Aarav Sharma", status: "mismatch" }],
  };
  assert.equal(changedSince(snapshot, now, 3).facts, true);
});

test("stale: an edited fact is a change", () => {
  const now: Facts = { ...evaluated, english: [{ test: "ielts", overall: 6.5, testDate: "2025-11-15" }] };
  assert.equal(changedSince(snapshot, now, 3).facts, true);
});

test("stale: new program settings are a change on their own", () => {
  assert.deepEqual(changedSince(snapshot, evaluated, 4), { facts: false, settings: true });
});
