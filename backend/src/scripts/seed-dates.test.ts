import { test } from "node:test";
import assert from "node:assert/strict";
import { DAY, creationWindow, termStart } from "./seed-dates.js";

const INTAKES = ["Summer 2026", "Fall 2026", "Winter 2027", "Summer 2027", "Fall 2027", "Winter 2028", "Summer 2028", "Fall 2028"];
const NOW = new Date("2026-12-22T09:00:00Z");

test("a demo application is never created in the future, whatever the intake", () => {
  for (const intake of INTAKES) {
    const { from, to } = creationWindow(termStart(intake), NOW);
    assert.ok(from < to, `${intake}: the window must start before it ends`);
    assert.ok(to <= NOW.getTime() - DAY, `${intake}: the window must end by yesterday`);
  }
});

test("an intake in the near future keeps its usual window before the term", () => {
  const { from, to } = creationWindow(termStart("Summer 2027"), NOW);
  assert.equal(new Date(from).toISOString().slice(0, 10), "2026-09-03");
  assert.equal(new Date(to).toISOString().slice(0, 10), "2026-12-21");
});

test("an intake far in the future starts from the floor instead of the future", () => {
  const { from } = creationWindow(termStart("Fall 2028"), NOW);
  assert.equal(new Date(from).toISOString().slice(0, 10), "2026-03-01");
});
