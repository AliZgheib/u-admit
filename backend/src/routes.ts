import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { actorOf, requireAdmin, requireStaff } from "./auth.js";
import { getDb } from "./db/client.js";
import { applications, auditLog, decisions, documents, evaluations, programs, reviewerFeedback } from "./db/schema.js";
import { DEFAULT_CONFIG, programConfigSchema } from "./config/program-config.js";
import multer from "multer";
import { DOC_TYPES, type DocType } from "./config/program-config.js";
import { EXTRACTABLE, ExtractError, extractFromDocument } from "./extract.js";
import { evaluate } from "./rules/evaluate.js";
import { emptyFacts, factsSchema } from "./rules/facts-schema.js";

const wrap =
  (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req, res, next: NextFunction) => {
    fn(req, res).catch(next);
  };

const OUTCOMES = ["admit", "admit_conditionally", "request_documents", "do_not_admit"] as const;

async function audit(actor: string, action: string, entity: string, entityId?: string, detail?: unknown) {
  await getDb().insert(auditLog).values({ actor, action, entity, entityId, detail: detail ?? null });
}

// The first program exists from the start, so the list is never empty.
async function allPrograms() {
  const db = getDb();
  let rows = await db.select().from(programs).orderBy(programs.createdAt);
  if (!rows.length) {
    rows = await db.insert(programs).values({ name: DEFAULT_CONFIG.programName, config: DEFAULT_CONFIG }).returning();
  }
  return rows;
}

async function programById(id: string) {
  const [row] = await getDb().select().from(programs).where(eq(programs.id, id));
  return row;
}

export const router = Router();
router.use(requireStaff);

router.get("/me", (_req, res) => {
  res.json(actorOf(res));
});

// ---------- programs ----------
router.get("/programs", wrap(async (_req, res) => {
  res.json(await allPrograms());
}));

router.post("/programs", requireAdmin, wrap(async (req, res) => {
  const body = z.object({ name: z.string().min(1).max(200), copyFromId: z.string().uuid().optional() }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "A name is required" });
    return;
  }
  const source = body.data.copyFromId ? await programById(body.data.copyFromId) : undefined;
  const config = { ...(source?.config ?? DEFAULT_CONFIG), programName: body.data.name };
  const actor = actorOf(res).userId;
  const [row] = await getDb().insert(programs).values({ name: body.data.name, config, updatedBy: actor }).returning();
  await audit(actor, "program.create", "program", row.id, { copiedFrom: source?.id ?? null });
  res.status(201).json(row);
}));

router.put("/programs/:id", requireAdmin, wrap(async (req, res) => {
  const parsed = programConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings", issues: parsed.error.issues });
    return;
  }
  const prog = await programById(req.params.id);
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
  const prog = await programById(req.params.id);
  if (!prog) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if ((await allPrograms()).length <= 1) {
    res.status(409).json({ error: "This is the only program. Add another before deleting it." });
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
  res.json(await getDb().select(docColumns).from(documents).where(eq(documents.applicationId, req.params.id)).orderBy(documents.uploadedAt));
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
  const [app] = await db.select({ id: applications.id }).from(applications).where(eq(applications.id, req.params.id));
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
  const [row] = await getDb().select().from(documents).where(eq(documents.id, req.params.id));
  if (!row?.contentB64) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  res.setHeader("Content-Type", row.contentType);
  res.setHeader("Content-Disposition", `inline; filename="${encodeURIComponent(row.filename)}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.send(Buffer.from(row.contentB64, "base64"));
}));

router.delete("/documents/:id", wrap(async (req, res) => {
  const [row] = await getDb().delete(documents).where(eq(documents.id, req.params.id)).returning({ id: documents.id, type: documents.type });
  if (!row) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  await audit(actorOf(res).userId, "document.delete", "document", row.id, { type: row.type });
  res.status(204).end();
}));

router.post("/documents/:id/extract", wrap(async (req, res) => {
  const db = getDb();
  const [row] = await db.select().from(documents).where(eq(documents.id, req.params.id));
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
    await db.update(documents).set({ extracted }).where(eq(documents.id, row.id));
    await audit(actorOf(res).userId, "document.extract", "document", row.id, { type: row.type });
    res.json({ id: row.id, extracted });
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
  const db = getDb();
  const apps = await db.select().from(applications).orderBy(desc(applications.updatedAt));
  const progs = new Map((await allPrograms()).map((p) => [p.id, p.name]));
  const evals = await db.select().from(evaluations).orderBy(desc(evaluations.createdAt));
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
  const body = z.object({ applicantName: z.string().min(1).max(200), intake: z.string().max(50).optional(), programId: z.string().uuid() }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "applicantName and programId are required" });
    return;
  }
  const actor = actorOf(res).userId;
  const prog = await programById(body.data.programId);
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
  const [app] = await db.select({ id: applications.id, status: applications.status, name: applications.applicantName }).from(applications).where(eq(applications.id, req.params.id));
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  if (app.status === "decided") {
    res.status(409).json({ error: "This application has a recorded decision, so it cannot be deleted." });
    return;
  }
  await db.delete(decisions).where(eq(decisions.applicationId, app.id));
  await db.delete(applications).where(eq(applications.id, app.id));
  await audit(actorOf(res).userId, "application.delete", "application", app.id);
  res.status(204).end();
}));

router.get("/applications/:id", wrap(async (req, res) => {
  const db = getDb();
  const [app] = await db.select().from(applications).where(eq(applications.id, req.params.id));
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const evals = await db.select().from(evaluations).where(eq(evaluations.applicationId, app.id)).orderBy(desc(evaluations.createdAt));
  const decs = await db.select().from(decisions).where(eq(decisions.applicationId, app.id)).orderBy(desc(decisions.decidedAt));
  const prog = await programById(app.programId);
  res.json({ application: app, program: prog ? { id: prog.id, name: prog.name } : null, evaluations: evals, decisions: decs });
}));

router.put("/applications/:id/facts", wrap(async (req, res) => {
  const parsed = factsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid facts", issues: parsed.error.issues });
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
  const [app] = await db.select().from(applications).where(eq(applications.id, req.params.id));
  if (!app) {
    res.status(404).json({ error: "Not found" });
    return;
  }
  const prog = await programById(app.programId);
  if (!prog) {
    res.status(409).json({ error: "This application program no longer exists" });
    return;
  }
  const result = evaluate(prog.config, app.facts);
  const actor = actorOf(res).userId;
  const [row] = await db
    .insert(evaluations)
    .values({ applicationId: app.id, programVersion: prog.version, configSnapshot: prog.config, factsSnapshot: app.facts, result, createdBy: actor })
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
  const [row] = await getDb()
    .insert(reviewerFeedback)
    .values({ evaluationId: req.params.id, ruleId: body.data.ruleId, agreed: body.data.agreed, givenBy: actorOf(res).userId })
    .returning();
  res.status(201).json(row);
}));

// ---------- analytics ----------
router.get("/analytics", wrap(async (_req, res) => {
  const db = getDb();
  const apps = await db.select().from(applications);
  const decs = await db.select().from(decisions);
  const evals = await db.select().from(evaluations);
  const fb = await db.select().from(reviewerFeedback);

  const count = <T,>(items: T[], key: (x: T) => string) =>
    items.reduce<Record<string, number>>((m, x) => ((m[key(x)] = (m[key(x)] ?? 0) + 1), m), {});

  // Only each application's latest decision counts.
  const latestDecision = new Map<string, (typeof decs)[number]>();
  for (const d of [...decs].sort((a, b) => +a.decidedAt - +b.decidedAt)) latestDecision.set(d.applicationId, d);

  // Which requirements are most often flagged, across each application's latest evaluation.
  const latestEval = new Map<string, (typeof evals)[number]>();
  for (const e of [...evals].sort((a, b) => +a.createdAt - +b.createdAt)) latestEval.set(e.applicationId, e);
  const flagged: Record<string, { label: string; concern: number; missing: number }> = {};
  for (const e of latestEval.values()) {
    for (const r of e.result.results) {
      if (!r.required || r.status === "met") continue;
      flagged[r.id] ??= { label: r.label, concern: 0, missing: 0 };
      flagged[r.id][r.status === "concern" ? "concern" : "missing"]++;
    }
  }

  const agreed = fb.filter((f) => f.agreed).length;
  res.json({
    applications: { total: apps.length, byStatus: count(apps, (a) => a.status) },
    decisions: { total: latestDecision.size, byOutcome: count([...latestDecision.values()], (d) => d.outcome) },
    mostFlagged: Object.entries(flagged)
      .map(([id, v]) => ({ id, ...v }))
      .sort((a, b) => b.concern + b.missing - (a.concern + a.missing)),
    reviewerAgreement: { answers: fb.length, agreed, rate: fb.length ? agreed / fb.length : null },
  });
}));
