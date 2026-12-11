import { Router, type NextFunction, type Request, type RequestHandler, type Response } from "express";
import { desc, eq } from "drizzle-orm";
import { z } from "zod";
import { actorOf, requireAdmin, requireStaff } from "./auth.js";
import { getDb } from "./db/client.js";
import { applications, auditLog, decisions, evaluations, programs, reviewerFeedback } from "./db/schema.js";
import { DEFAULT_CONFIG, programConfigSchema } from "./config/program-config.js";
import { GRADING_SCALES } from "./config/grading-scales.js";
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

async function currentProgram() {
  const db = getDb();
  const [row] = await db.select().from(programs).orderBy(programs.updatedAt).limit(1);
  if (row) return row;
  const [created] = await db.insert(programs).values({ name: DEFAULT_CONFIG.programName, config: DEFAULT_CONFIG }).returning();
  return created;
}

export const router = Router();
router.use(requireStaff);

router.get("/me", (_req, res) => {
  res.json(actorOf(res));
});

router.get("/grading-scales", (_req, res) => {
  res.json(Object.values(GRADING_SCALES).map(({ id, name }) => ({ id, name })));
});

// ---------- program settings ----------
router.get("/program", wrap(async (_req, res) => {
  res.json(await currentProgram());
}));

router.put("/program", requireAdmin, wrap(async (req, res) => {
  const parsed = programConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid settings", issues: parsed.error.issues });
    return;
  }
  const actor = actorOf(res).userId;
  const prog = await currentProgram();
  const [updated] = await getDb()
    .update(programs)
    .set({ config: parsed.data, name: parsed.data.programName, version: prog.version + 1, updatedBy: actor, updatedAt: new Date() })
    .where(eq(programs.id, prog.id))
    .returning();
  await audit(actor, "program.update", "program", prog.id, { version: updated.version });
  res.json(updated);
}));

// ---------- applications ----------
router.get("/applications", wrap(async (_req, res) => {
  const db = getDb();
  const apps = await db.select().from(applications).orderBy(desc(applications.updatedAt));
  const evals = await db.select().from(evaluations).orderBy(desc(evaluations.createdAt));
  const latest = new Map<string, (typeof evals)[number]>();
  for (const e of evals) if (!latest.has(e.applicationId)) latest.set(e.applicationId, e);
  res.json(
    apps.map((a) => ({
      id: a.id,
      applicantName: a.applicantName,
      intake: a.intake,
      status: a.status,
      updatedAt: a.updatedAt,
      summary: latest.get(a.id)?.result.summary ?? null,
    })),
  );
}));

router.post("/applications", wrap(async (req, res) => {
  const body = z.object({ applicantName: z.string().min(1).max(200), intake: z.string().max(50).optional() }).safeParse(req.body);
  if (!body.success) {
    res.status(400).json({ error: "applicantName is required" });
    return;
  }
  const actor = actorOf(res).userId;
  const prog = await currentProgram();
  const [row] = await getDb()
    .insert(applications)
    .values({ programId: prog.id, applicantName: body.data.applicantName, intake: body.data.intake, facts: emptyFacts(), createdBy: actor })
    .returning();
  await audit(actor, "application.create", "application", row.id);
  res.status(201).json(row);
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
  res.json({ application: app, evaluations: evals, decisions: decs });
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
  const prog = await currentProgram();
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
