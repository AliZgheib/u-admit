import test from "node:test";
import assert from "node:assert/strict";
import { parseIntake } from "./intake.js";

test("intake: a term and a year are read", () => {
  assert.deepEqual(parseIntake("Fall 2027"), { term: "Fall", year: 2027 });
  assert.deepEqual(parseIntake("Winter 2028"), { term: "Winter", year: 2028 });
});

test("intake: values from QA testing are rejected", () => {
  for (const bad of ["1234", "@@@", "", "Spring 2027", "Fall 27", "fall 2027"]) assert.equal(parseIntake(bad), null, bad);
  assert.equal(parseIntake(undefined), null);
});
