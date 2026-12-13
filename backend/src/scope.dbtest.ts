import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { eq, inArray } from "drizzle-orm";
import { DEFAULT_CONFIG } from "./config/program-config.js";
import { getDb } from "./db/client.js";
import { applications, documents, evaluations, programs } from "./db/schema.js";
import { evaluate } from "./rules/evaluate.js";
import { emptyFacts } from "./rules/facts-schema.js";
import { applicationInOrg, documentInOrg, evaluationInOrg, orgApplications, orgPrograms, programInOrg } from "./scope.js";

// Runs against the real database with throwaway rows in two made-up organizations, then removes them.
const A = "org_test_scope_a";
const B = "org_test_scope_b";
const made: { prog: Record<string, string>; app: Record<string, string>; doc: Record<string, string>; ev: Record<string, string> } = { prog: {}, app: {}, doc: {}, ev: {} };

before(async () => {
  const db = getDb();
  for (const org of [A, B]) {
    const [p] = await db.insert(programs).values({ orgId: org, name: `Test ${org}`, config: DEFAULT_CONFIG }).returning();
    const [a] = await db.insert(applications).values({ programId: p.id, applicantName: `Applicant ${org}`, intake: "Fall 2027", facts: emptyFacts(), createdBy: "test" }).returning();
    const [d] = await db.insert(documents).values({ applicationId: a.id, type: "transcript", filename: "t.pdf", storageKey: "postgres", contentB64: "AA==", contentType: "application/pdf", sizeBytes: 1, uploadedBy: "test" }).returning();
    const [e] = await db.insert(evaluations).values({ applicationId: a.id, programVersion: 1, configSnapshot: DEFAULT_CONFIG, factsSnapshot: emptyFacts(), result: evaluate(DEFAULT_CONFIG, emptyFacts()), createdBy: "test" }).returning();
    made.prog[org] = p.id; made.app[org] = a.id; made.doc[org] = d.id; made.ev[org] = e.id;
  }
});

after(async () => {
  const db = getDb();
  const apps = Object.values(made.app);
  if (apps.length) await db.delete(applications).where(inArray(applications.id, apps));
  const progs = Object.values(made.prog);
  if (progs.length) await db.delete(programs).where(inArray(programs.id, progs));
  assert.equal((await db.select().from(programs).where(eq(programs.orgId, A))).length, 0);
});

test("an organization sees its own program, application, document and evaluation", async () => {
  assert.ok(await programInOrg(made.prog[A], A));
  assert.ok(await applicationInOrg(made.app[A], A));
  assert.ok(await documentInOrg(made.doc[A], A));
  assert.ok(await evaluationInOrg(made.ev[A], A));
});

test("another organization gets nothing for the same ids", async () => {
  assert.equal(await programInOrg(made.prog[A], B), undefined);
  assert.equal(await applicationInOrg(made.app[A], B), undefined);
  assert.equal(await documentInOrg(made.doc[A], B), undefined);
  assert.equal(await evaluationInOrg(made.ev[A], B), undefined);
});

test("lists only contain the organization's own records", async () => {
  const progsA = await orgPrograms(A);
  assert.deepEqual(progsA.map((p) => p.id), [made.prog[A]]);
  const appsA = await orgApplications(A);
  assert.deepEqual(appsA.map((a) => a.id), [made.app[A]]);
  assert.deepEqual((await orgApplications("org_nobody")).length, 0);
});
