import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { actorOf, requireAdmin, requireStaff } from "./auth.js";
import { getDb } from "./db/client.js";
import { applications, auditLog, decisions, documents, evaluations, programs, reviewerFeedback } from "./db/schema.js";
import { NEW_PROGRAM_CONFIG, programConfigSchema } from "./config/program-config.js";
import multer from "multer";
import { DOC_TYPES, type DocType } from "./config/program-config.js";
import { EXTRACTABLE, ExtractError, extractFromDocument } from "./extract.js";
import { applicationInOrg, documentInOrg, evaluationInOrg, orgApplications, orgPrograms, programInOrg } from "./scope.js";
import { evaluate } from "./rules/evaluate.js";
import { nameMatch } from "./names.js";
import type { Facts } from "./rules/types.js";
import { emptyFacts, factsSchema } from "./rules/facts-schema.js";
import { intakeError } from "./rules/intake.js";
import { changedSince } from "./rules/stale.js";
import { flaggedTopics } from "./rules/flag-topics.js";

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const OUTCOMES = ["admit", "admit_conditionally", "request_documents", "do_not_admit"] as const;

async function audit(actor: string, action: string, entity: string, entityId?: string, detail?: unknown) {
  await getDb().insert(auditLog).values({ actor, action, entity, entityId, detail: detail ?? null });
}

// The uploaded files decide which documents were received and how many letters there are. Staff do not
// tick these by hand. Everything else in the facts is what staff confirmed.
// The name the reader found on a document, and whether it matches the applicant. nameCheck is null for a
// file that was not read, or was read before names were captured.
function withNameCheck<T extends { extracted: unknown }>(row: T, applicantName: string) {
  const ex = row.extracted as { holderName?: string | null } | null;
  const read = ex != null && typeof ex === "object" && "holderName" in ex;
  return { ...row, holderName: read ? (ex.holderName ?? null) : null, nameCheck: read ? nameMatch(applicantName, ex.holderName) : null };
}

async function effectiveFacts(app: { id: string; facts: Facts; applicantName: string; intake: string | null }): Promise<Facts> {
  const rows = await getDb().select({ type: documents.type, filename: documents.filename, extracted: documents.extracted }).from(documents).where(eq(documents.applicationId, app.id));
  const types = rows.map((r) => r.type as DocType);
  const documentNames = rows.flatMap((r) => {
    const c = withNameCheck(r, app.applicantName);
    return c.nameCheck ? [{ type: r.type as DocType, filename: r.filename, holderName: c.holderName, status: c.nameCheck }] : [];
  });
  const received = [...new Set(types)];
  const letters = types.filter((t) => t === "reference_letter").map(() => ({}));
  return {
    ...app.facts,
    documents: received,
    letters,
    documentNames,
    intake: app.intake ?? undefined,
    statement: received.includes("statement") ? { wordCount: app.facts.statement?.wordCount } : undefined,
  };
}

export const router = Router();
router.use(requireStaff);

router.get("/me", (_req, res) => {
  res.json(actorOf(res));
});

// ---------- programs ----------
router.get("/programs", wrap(async (_req, res) => {
  res.json(await orgPrograms(actorOf(res).orgId));
}));

router.post("/programs", requireAdmin, wrap(async (req, res) => {
  const body = z.object({ name: z.string().min(1).max(200), copyFromId: z.string().uuid().optional() }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "A name is required" });
    return;
  }
  const orgId = actorOf(res).orgId;
  const source = body.data.copyFromId ? await programInOrg(body.data.copyFromId, orgId) : undefined;
  if (body.data.copyFromId && !source) {
    res.status(400).json({ error: "Unknown program" });
    return;
  }
  const config = { ...(source?.config ?? NEW_PROGRAM_CONFIG), programName: body.data.name };
  const actor = actorOf(res).userId;
  const [row] = await getDb().insert(programs).values({ orgId, name: body.data.name, config, updatedBy: actor }).returning();
  await audit(actor, "program.create", "program", row.id, { copiedFrom: source?.id ?? null });
  res.status(201).json(row);
}));

router.put("/programs/:id", requireAdmin, wrap(async (req, res) => {
  const parsed = programConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings", issues: parsed.error.issues });
    return;
  }
  const prog = await programInOrg(req.params.id, actorOf(res).orgId);
  if (!prog) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const actor = actorOf(res).userId;
  const [updated] = await getDb()
    .update(programs)
    .set({ config: parsed.data, name: parsed.data.programName, version: prog.version + 1, updatedBy: actor, updatedAt: new Date() })
    .where(eq(programs.id, prog.id))
    .returning();
  await audit(actor, "program.update", "program", prog.id, { version: updated.version });
  res.json(updated);
}));

router.delete("/programs/:id", requireAdmin, wrap(async (req, res) => {
  const db = getDb();
  const prog = await programInOrg(req.params.id, actorOf(res).orgId);
  if (!prog) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const used = await db.select({ id: applications.id }).from(applications).where(eq(applications.programId, prog.id)).limit(1);
  if (used.length) {
    res.status(409).json({ error: "This program has applications, so it cannot be deleted." });
    return;
  }
  await db.delete(programs).where(eq(programs.id, prog.id));
  await audit(actorOf(res).userId, "program.delete", "program", prog.id, { name: prog.name });
  res.status(204).end();
}));

// ---------- documents ----------
// Files are kept in the database for now. Vercel limits a request body to about 4.5 MB, so uploads stop at 4 MB.
const MAX_FILE = 4 * 1024 * 1024;
const FILE_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"];
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE, files: 1 } });
const docColumns = {
  id: documents.id,
  applicationId: documents.applicationId,
  type: documents.type,
  filename: documents.filename,
  contentType: documents.contentType,
  sizeBytes: documents.sizeBytes,
  extracted: documents.extracted,
  confirmed: documents.confirmed,
  uploadedAt: documents.uploadedAt,
};

router.get("/applications/:id/documents", wrap(async (req, res) => {
  const app = await applicationInOrg(req.params.id, actorOf(res).orgId);
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const rows = await getDb().select(docColumns).from(documents).where(eq(documents.applicationId, req.params.id)).orderBy(documents.uploadedAt);
  res.json(rows.map((r) => withNameCheck(r, app.applicantName)));
}));

router.post("/applications/:id/documents", (req, res, next) => {
  upload.single("file")(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ error: "The file is larger than 4 MB. Upload a smaller or compressed copy." });
      return;
    }
    next(err);
  });
}, wrap(async (req, res) => {
  const type = String(req.body?.docType ?? "") as DocType;
  if (!(DOC_TYPES as readonly string[]).includes(type)) {
    res.status(400).json({ error: "Choose what kind of document this is." });
    return;
  }
  if (!req.file) {
    res.status(400).json({ error: "Choose a file to upload." });
    return;
  }
  if (!FILE_TYPES.includes(req.file.mimetype)) {
    res.status(400).json({ error: "Only PDF, PNG, JPEG and WEBP files are accepted." });
    return;
  }
  const db = getDb();
  const app = await applicationInOrg(req.params.id, actorOf(res).orgId);
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const actor = actorOf(res).userId;
  const [row] = await db
    .insert(documents)
    .values({
      applicationId: app.id,
      type,
      filename: req.file.originalname.slice(0, 200),
      storageKey: "postgres",
      contentB64: req.file.buffer.toString("base64"),
      contentType: req.file.mimetype,
      sizeBytes: req.file.size,
      uploadedBy: actor,
    })
    .returning(docColumns);
  await audit(actor, "document.upload", "document", row.id, { type, applicationId: app.id });
  res.status(201).json(row);
}));

router.get("/documents/:id/file", wrap(async (req, res) => {
  const row = await documentInOrg(req.params.id, actorOf(res).orgId);
  if (!row?.contentB64) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.setHeader("Content-Type", row.contentType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(row.filename)}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(Buffer.from(row.contentB64, "base64"));
}));

// Marks that staff applied this file's reading to the facts.
router.post("/documents/:id/confirm", wrap(async (req, res) => {
  const body = z.object({ confirmed: z.boolean() }).safeParse(req.body);
  const doc = await documentInOrg(req.params.id, actorOf(res).orgId);
  if (!body.success || !doc) {
    res.status(body.success ? 404 : 400).json({ error: body.success ? "Not found" : "confirmed is required" });
    return;
  }
  await getDb().update(documents).set({ confirmed: body.data.confirmed }).where(eq(documents.id, doc.id));
  await audit(actorOf(res).userId, body.data.confirmed ? "document.apply" : "document.unapply", "document", doc.id, { type: doc.type });
  res.status(204).end();
}));

router.delete("/documents/:id", wrap(async (req, res) => {
  const doc = await documentInOrg(req.params.id, actorOf(res).orgId);
  if (!doc) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  // Facts that came from this file go with it, so a removed file cannot keep affecting the evaluation.
  const db = getDb();
  const [owner] = await db.select({ id: applications.id, facts: applications.facts }).from(applications).where(eq(applications.id, doc.applicationId));
  if (owner) {
    const f = owner.facts;
    const next: Facts = {
      ...f,
      transcript: f.transcript?.sourceDocId === doc.id ? undefined : f.transcript,
      degree: f.degree?.sourceDocId === doc.id ? undefined : f.degree,
      english: f.english.filter((e) => e.sourceDocId !== doc.id),
    };
    await db.update(applications).set({ facts: next, updatedAt: new Date() }).where(eq(applications.id, owner.id));
  }
  const [row] = await db.delete(documents).where(eq(documents.id, doc.id)).returning({ id: documents.id, type: documents.type });
  await audit(actorOf(res).userId, "document.delete", "document", row.id, { type: row.type });
  res.status(204).end();
}));

router.post("/documents/:id/extract", wrap(async (req, res) => {
  const db = getDb();
  const row = await documentInOrg(req.params.id, actorOf(res).orgId);
  if (!row?.contentB64) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (!EXTRACTABLE[row.type as DocType]) {
    res.status(400).json({ error: "This document type is not read automatically." });
    return;
  }
  try {
    const extracted = await extractFromDocument(row.type as DocType, row.contentType, row.contentB64);
    await db.update(documents).set({ extracted, confirmed: false }).where(eq(documents.id, row.id));
    await audit(actorOf(res).userId, "document.extract", "document", row.id, { type: row.type });
    const [owner] = await db.select({ applicantName: applications.applicantName }).from(applications).where(eq(applications.id, row.applicationId));
    const { holderName, nameCheck } = withNameCheck({ extracted }, owner?.applicantName ?? "");
    res.json({ id: row.id, extracted, holderName, nameCheck });
  } catch (e) {
    if (e instanceof ExtractError) {
      res.status(e.status).json({ error: e.message });
      return;
    }
    throw e;
  }
}));

// ---------- applications ----------
router.get("/applications", wrap(async (_req, res) => {
  const orgId = actorOf(res).orgId;
  const apps = (await orgApplications(orgId)).sort((a, b) => +b.updatedAt - +a.updatedAt);
  const progs = new Map((await orgPrograms(orgId)).map((p) => [p.id, p.name]));
  const evals = apps.length
    ? await getDb().select().from(evaluations).where(inArray(evaluations.applicationId, apps.map((a) => a.id))).orderBy(desc(evaluations.createdAt))
    : [];
  const latest = new Map<string, (typeof evals)[number]>();
  for (const e of evals) if (!latest.has(e.applicationId)) latest.set(e.applicationId, e);
  res.json(
    apps.map((a) => ({
      id: a.id,
      applicantName: a.applicantName,
      intake: a.intake,
      programName: progs.get(a.programId) ?? "",
      status: a.status,
      updatedAt: a.updatedAt,
      summary: latest.get(a.id)?.result.summary ?? null,
    })),
  );
}));

router.post("/applications", wrap(async (req, res) => {
  const body = z.object({ applicantName: z.string().min(1).max(200), intake: z.string().max(50), programId: z.string().uuid() }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "applicantName, intake and programId are required" });
    return;
  }
  // The intake decides when the term starts, which the English test check needs.
  const problem = intakeError(body.data.intake);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  const actor = actorOf(res).userId;
  const prog = await programInOrg(body.data.programId, actorOf(res).orgId);
  if (!prog) {
    res.status(400).json({ error: "Unknown program" });
    return;
  }
  const [row] = await getDb()
    .insert(applications)
    .values({ programId: prog.id, applicantName: body.data.applicantName, intake: body.data.intake, facts: emptyFacts(), createdBy: actor })
    .returning();
  await audit(actor, "application.create", "application", row.id);
  res.status(201).json(row);
}));

// Removes an application with its documents, evaluations, feedback and decisions. Only an admin can,
// and never one with a recorded decision: that is the record of an outcome.
router.delete("/applications/:id", requireAdmin, wrap(async (req, res) => {
  const db = getDb();
  const app = await applicationInOrg(req.params.id, actorOf(res).orgId);
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  // An admin may delete a decided application too. The audit entry keeps who did it, and that a decision was erased.
  await db.delete(decisions).where(eq(decisions.applicationId, app.id));
  await db.delete(applications).where(eq(applications.id, app.id));
  await audit(actorOf(res).userId, "application.delete", "application", app.id, { applicant: app.applicantName, status: app.status });
  res.status(204).end();
}));

router.get("/applications/:id", wrap(async (req, res) => {
  const db = getDb();
  const app = await applicationInOrg(req.params.id, actorOf(res).orgId);
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const evals = await db.select().from(evaluations).where(eq(evaluations.applicationId, app.id)).orderBy(desc(evaluations.createdAt));
  const decs = await db.select().from(decisions).where(eq(decisions.applicationId, app.id)).orderBy(desc(decisions.decidedAt));
  const prog = await programInOrg(app.programId, actorOf(res).orgId);
  // lastYears: the years the second average route covers, or null when the program does not offer it.
  const lastYears = prog && prog.config.average.lastYearsPercent !== null ? prog.config.average.lastYears : null;
  // Whether the latest results still match the application and its program, or were run before a change.
  const latest = evals[0];
  const changed = latest && prog ? changedSince(latest, await effectiveFacts(app), prog.version) : null;
  res.json({ application: app, program: prog ? { id: prog.id, name: prog.name, version: prog.version, documents: prog.config.documents, statementMinWords: prog.config.statement.minWords, lastYears } : null, evaluations: evals, decisions: decs, changedSince: changed });
}));

// Changes the intake. A decided application keeps the intake it was decided under.
router.put("/applications/:id/intake", wrap(async (req, res) => {
  const body = z.object({ intake: z.string().max(50) }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "intake is required" });
    return;
  }
  const problem = intakeError(body.data.intake);
  if (problem) {
    res.status(400).json({ error: problem });
    return;
  }
  const app = await applicationInOrg(req.params.id, actorOf(res).orgId);
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (app.status === "decided") {
    res.status(409).json({ error: "This application has a decision, so its intake can no longer be changed." });
    return;
  }
  const [row] = await getDb().update(applications).set({ intake: body.data.intake, updatedAt: new Date() }).where(eq(applications.id, app.id)).returning();
  await audit(actorOf(res).userId, "application.intake", "application", app.id, { from: app.intake, to: body.data.intake });
  res.json(row);
}));

router.put("/applications/:id/facts", wrap(async (req, res) => {
  const parsed = factsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid facts", issues: parsed.error.issues });
    return;
  }
  if (!(await applicationInOrg(req.params.id, actorOf(res).orgId))) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const actor = actorOf(res).userId;
  const [row] = await getDb()
    .update(applications)
    .set({ facts: parsed.data, updatedAt: new Date() })
    .where(eq(applications.id, req.params.id))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await audit(actor, "application.facts", "application", row.id);
  res.json(row);
}));

// Runs the rules on the confirmed facts with the current settings and keeps the result.
router.post("/applications/:id/evaluate", wrap(async (req, res) => {
  const db = getDb();
  const app = await applicationInOrg(req.params.id, actorOf(res).orgId);
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const prog = await programInOrg(app.programId, actorOf(res).orgId);
  if (!prog) {
    res.status(409).json({ error: "This application program no longer exists" });
    return;
  }
  const facts = await effectiveFacts(app);
  const result = evaluate(prog.config, facts);
  const actor = actorOf(res).userId;
  const [row] = await db
    .insert(evaluations)
    .values({ applicationId: app.id, programVersion: prog.version, configSnapshot: prog.config, factsSnapshot: facts, result, createdBy: actor })
    .returning();
  if (app.status === "draft") await db.update(applications).set({ status: "in_review", updatedAt: new Date() }).where(eq(applications.id, app.id));
  await audit(actor, "application.evaluate", "application", app.id, { evaluationId: row.id, programVersion: prog.version });
  res.status(201).json(row);
}));

router.post("/applications/:id/decision", wrap(async (req, res) => {
  const body = z
    .object({ outcome: z.enum(OUTCOMES), note: z.string().max(2000).optional(), evaluationId: z.string().uuid().optional() })
    .safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "Invalid decision", issues: body.error.issues });
    return;
  }
  const orgId = actorOf(res).orgId;
  const owned = await applicationInOrg(req.params.id, orgId);
  if (!owned) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (body.data.evaluationId) {
    const ev = await evaluationInOrg(body.data.evaluationId, orgId);
    if (!ev || ev.applicationId !== owned.id) {
      res.status(400).json({ error: "Unknown evaluation" });
      return;
    }
  }
  const db = getDb();
  const actor = actorOf(res).userId;
  const [row] = await db
    .insert(decisions)
    .values({ applicationId: req.params.id, outcome: body.data.outcome, note: body.data.note, evaluationId: body.data.evaluationId, decidedBy: actor })
    .returning();
  await db.update(applications).set({ status: "decided", updatedAt: new Date() }).where(eq(applications.id, req.params.id));
  await audit(actor, "application.decision", "application", req.params.id, { outcome: body.data.outcome });
  res.status(201).json(row);
}));

router.post("/evaluations/:id/feedback", wrap(async (req, res) => {
  const body = z.object({ ruleId: z.string().min(1), agreed: z.boolean() }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "ruleId and agreed are required" });
    return;
  }
  if (!(await evaluationInOrg(req.params.id, actorOf(res).orgId))) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const [row] = await getDb()
    .insert(reviewerFeedback)
    .values({ evaluationId: req.params.id, ruleId: body.data.ruleId, agreed: body.data.agreed, givenBy: actorOf(res).userId })
    .returning();
  res.status(201).json(row);
}));

// ---------- analytics ----------
router.get("/analytics", wrap(async (_req, res) => {
  const db = getDb();
  const apps = await orgApplications(actorOf(res).orgId);
  const ids = apps.map((a) => a.id);
  const decs = ids.length ? await db.select().from(decisions).where(inArray(decisions.applicationId, ids)) : [];
  const evals = ids.length ? await db.select().from(evaluations).where(inArray(evaluations.applicationId, ids)) : [];
  const evalIds = evals.map((e) => e.id);
  const fb = evalIds.length ? await db.select().from(reviewerFeedback).where(inArray(reviewerFeedback.evaluationId, evalIds)) : [];

  const count = <T,>(items: T[], key: (x: T) => string) =>
    items.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});

  // Only each application's latest decision counts.
  const latestDecision = new Map<string, (typeof decs)[number]>();
  for (const d of [...decs].sort((a, b) => +a.decidedAt - +b.decidedAt)) latestDecision.set(d.applicationId, d);

  // Which topics are most often flagged (a document check and a value check on one subject count once), across each application's latest evaluation.
  const latestEval = new Map<string, (typeof evals)[number]>();
  for (const e of [...evals].sort((a, b) => +a.createdAt - +b.createdAt)) latestEval.set(e.applicationId, e);
  const flagged: Record<string, { label: string; concern: number; missing: number; unclear: number }> = {};
  for (const e of latestEval.values()) {
    for (const t of flaggedTopics(e.result.results)) {
      flagged[t.key] ??= { label: t.label, concern: 0, missing: 0, unclear: 0 };
      flagged[t.key][t.status]++;
    }
  }

  const agreed = fb.filter((f) => f.agreed).length;

  // How many applications each program and each intake has, for the Overview charts.
  const programNames = new Map((await orgPrograms(actorOf(res).orgId)).map((p) => [p.id, p.name]));
  const byProgram = Object.entries(count(apps, (a) => a.programId))
    .map(([id, n]) => ({ name: programNames.get(id) ?? "Unknown program", count: n }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const termOrder = ["Winter", "Summer", "Fall"];
  const byIntake = Object.entries(count(apps, (a) => a.intake))
    .map(([intake, n]) => {
      const here = apps.filter((a) => a.intake === intake);
      return { intake, count: n, draft: here.filter((a) => a.status === "draft").length, inReview: here.filter((a) => a.status === "in_review").length, decided: here.filter((a) => a.status === "decided").length };
    })
    .sort((a, b) => {
      const [ta, ya] = a.intake.split(" ");
      const [tb, yb] = b.intake.split(" ");
      return Number(ya) - Number(yb) || termOrder.indexOf(ta) - termOrder.indexOf(tb);
    });

  // Applications created and decisions recorded in each calendar month, oldest first, with empty months between filled in.
  const monthOf = (d: Date) => d.toISOString().slice(0, 7);
  const made = count(apps, (a) => monthOf(a.createdAt));
  const decidedIn = count([...latestDecision.values()], (d) => monthOf(d.decidedAt));
  const months = [...new Set([...Object.keys(made), ...Object.keys(decidedIn)])].sort();
  const byMonth: { month: string; created: number; decided: number }[] = [];
  if (months.length) {
    let [y, m] = months[0].split("-").map(Number);
    const [ly, lm] = months[months.length - 1].split("-").map(Number);
    while (y < ly || (y === ly && m <= lm)) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      byMonth.push({ month: key, created: made[key] ?? 0, decided: decidedIn[key] ?? 0 });
      if (++m > 12) [y, m] = [y + 1, 1];
    }
  }

  res.json({
    applications: { total: apps.length, byStatus: count(apps, (a) => a.status) },
    byProgram,
    byIntake,
    byMonth,
    decisions: { total: latestDecision.size, byOutcome: count([...latestDecision.values()], (d) => d.outcome) },
    mostFlagged: Object.entries(flagged)
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => b.concern + b.missing + b.unclear - (a.concern + a.missing + a.unclear)),
    reviewerAgreement: { answers: fb.length, agreed, rate: fb.length ? agreed / fb.length : null },
  });
}));
