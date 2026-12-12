import { test } from "node:test";
import assert from "node:assert/strict";
import { nameMatch } from "./names.js";

test("the same name matches whatever the case, accents or order", () => {
  assert.equal(nameMatch("Ali Zgheib", "ALI ZGHEIB"), "match");
  assert.equal(nameMatch("Ali Zgheib", "Zgheib, Ali"), "match");
  assert.equal(nameMatch("Jose Garcia", "José García"), "match");
});

test("a middle name or an initial does not break a match", () => {
  assert.equal(nameMatch("Ali Zgheib", "Ali Hassan Zgheib"), "match");
  assert.equal(nameMatch("Ali Hassan Zgheib", "A. Zgheib"), "match");
});

test("a one-letter spelling difference in a long name still matches", () => {
  assert.equal(nameMatch("Mohamed Abdelsater", "Mohammed Abdelsater"), "match");
});

test("a different person does not match", () => {
  assert.equal(nameMatch("Ali Zgheib", "Priya Shah"), "mismatch");
  assert.equal(nameMatch("Ali Zgheib", "Ali Khan"), "mismatch");
});

test("no readable name is unknown, not a mismatch", () => {
  assert.equal(nameMatch("Ali Zgheib", null), "unknown");
  assert.equal(nameMatch("Ali Zgheib", ""), "unknown");
  assert.equal(nameMatch("Ali Zgheib", "علي"), "unknown");
});
