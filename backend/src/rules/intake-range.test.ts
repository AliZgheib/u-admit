import test from "node:test";
import assert from "node:assert/strict";
import { intakeError, intakeYearRange } from "./intake.js";

const now = new Date("2026-12-13");

test("intake range: from one year back to five ahead of today", () => {
  assert.deepEqual(intakeYearRange(now), { min: 2025, max: 2031 });
});

test("intake range: a term and a year inside the range are accepted", () => {
  for (const ok of ["Fall 2027", "Winter 2025", "Summer 2031"]) assert.equal(intakeError(ok, now), null, ok);
});

test("intake range: a year outside the range is refused with the allowed years", () => {
  assert.match(intakeError("Fall 2024", now)!, /between 2025 and 2031/);
  assert.match(intakeError("Fall 2032", now)!, /between 2025 and 2031/);
});

test("intake range: a malformed value is refused", () => {
  for (const bad of ["", "Fall", "2027", "Spring 2027", "Fall 27", "Fall 20270", "fall 2027"]) assert.notEqual(intakeError(bad, now), null, bad);
});

test("intake range: the range moves with the date", () => {
  assert.equal(intakeError("Fall 2031", now), null);
  assert.notEqual(intakeError("Fall 2031", new Date("2025-01-01")), null);
});
