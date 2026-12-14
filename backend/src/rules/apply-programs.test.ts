import test from "node:test";
import assert from "node:assert/strict";
import { planPrograms, type ProgramDefinition, type SavedProgram } from "../config/apply-programs.js";
import { DEFAULT_CONFIG, type ProgramConfig } from "../config/program-config.js";

// Planning what applying programs from code would change on the site. Nothing here touches the database.
const mac: ProgramDefinition = { config: DEFAULT_CONFIG };
const renamed = (config: ProgramConfig, name: string): ProgramConfig => ({ ...structuredClone(config), programName: name });
const saved = (id: string, config: unknown, name = (config as ProgramConfig).programName, version = 1): SavedProgram => ({ id, name, version, config });

test("apply programs: a program not on the site is created", () => {
  const plan = planPrograms([mac], []);
  assert.equal(plan.steps[0].kind, "create");
  assert.equal(plan.steps[0].name, "Master of Applied Computing (MAC)");
});

test("apply programs: a program that already matches is left unchanged", () => {
  const plan = planPrograms([mac], [saved("a", JSON.parse(JSON.stringify(DEFAULT_CONFIG)), undefined, 7)]);
  assert.deepEqual(plan.steps, [{ kind: "unchanged", name: "Master of Applied Computing (MAC)", id: "a", version: 7 }]);
});

test("apply programs: a difference is listed setting by setting, with the old settings kept", () => {
  const old = structuredClone(DEFAULT_CONFIG);
  old.average.lastYears = 3;
  old.documents.identity = "optional";
  const step = planPrograms([mac], [saved("a", old, undefined, 7)]).steps[0];
  assert.equal(step.kind, "update");
  if (step.kind !== "update") return;
  assert.equal(step.version, 7);
  assert.deepEqual(step.changes, [
    { path: "average.lastYears", from: 3, to: 2 },
    { path: "documents.identity", from: "optional", to: "off" },
  ]);
  assert.deepEqual(step.previous, old);
});

test("apply programs: settings saved under old names are read the way the app reads them", () => {
  const old = JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as Record<string, any>;
  old.average = { minPercent: 70, minGpa4: 3, lastThreeYearsPercent: 77 }; // before the final-years setting
  const step = planPrograms([mac], [saved("a", old)]).steps[0];
  assert.equal(step.kind, "update");
  if (step.kind === "update") assert.deepEqual(step.changes, [{ path: "average.lastYears", from: 3, to: 2 }]);
});

test("apply programs: a program found under a previous name is updated and renamed, not added again", () => {
  const def: ProgramDefinition = { config: renamed(DEFAULT_CONFIG, "New name"), previousNames: ["Old name"] };
  const step = planPrograms([def], [saved("a", renamed(DEFAULT_CONFIG, "Old name"))]).steps[0];
  assert.equal(step.kind, "update");
  if (step.kind === "update") assert.deepEqual(step.changes, [{ path: "programName", from: "Old name", to: "New name" }]);
});

test("apply programs: two saved programs matching one definition are refused", () => {
  const def: ProgramDefinition = { config: renamed(DEFAULT_CONFIG, "New name"), previousNames: ["Old name"] };
  const both = [saved("a", renamed(DEFAULT_CONFIG, "Old name")), saved("b", renamed(DEFAULT_CONFIG, "New name"))];
  assert.throws(() => planPrograms([def], both), /2 programs on the site match/);
});

test("apply programs: invalid settings and two definitions with one name are refused", () => {
  const bad = structuredClone(DEFAULT_CONFIG);
  bad.average.lastYears = 9;
  assert.throws(() => planPrograms([{ config: bad }], []), /settings are not valid: average.lastYears/);
  assert.throws(() => planPrograms([mac, mac], []), /Two definitions are named/);
});

test("apply programs: a saved program no definition matches is left alone", () => {
  const plan = planPrograms([mac], [saved("x", renamed(DEFAULT_CONFIG, "MBA"))]);
  assert.deepEqual(plan.untouched, [{ id: "x", name: "MBA" }]);
  assert.equal(plan.steps[0].kind, "create");
});
