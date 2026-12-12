import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import { analyze } from "./lib/analyzer.js";
import { SAMPLES } from "./data/samples.js";
import { authMiddleware } from "./auth.js";
import { router } from "./routes.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:3000";
const DECISIONS_FILE = path.join(process.cwd(), "data", "decisions.json");

app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: "5mb" }));

// Staff API: every route needs a signed-in user with a role.
app.use("/api/v1", authMiddleware, router);

const loadDecisions = (): unknown[] => {
  try {
    return JSON.parse(fs.readFileSync(DECISIONS_FILE, "utf8"));
  } catch {
    return [];
  }
};

app.get("/api/health", (_req, res) => {
  res.json({ ok: true, name: "UAdmit API" });
});

app.get("/api/samples", (_req, res) => {
  res.json(SAMPLES);
});

// Nothing is stored. The application text is analyzed in memory only.
app.post("/api/analyze", (req, res) => {
  const pages: unknown = req.body?.pages;
  if (!Array.isArray(pages) || pages.some((p) => typeof p !== "string")) {
    res.status(400).json({ error: "pages must be an array of strings" });
    return;
  }
  res.json(analyze(pages as string[]));
});

app.get("/api/decision", (_req, res) => {
  res.json(loadDecisions());
});

// Stores only the reviewer's decision, note and Yes/No answers. Never the application text.
app.post("/api/decision", (req, res) => {
  const { source, decision, note, verdicts } = req.body ?? {};
  if (typeof decision !== "string" || !decision) {
    res.status(400).json({ error: "decision is required" });
    return;
  }
  const log = loadDecisions();
  log.push({ at: new Date().toISOString(), source, decision, note, verdicts });
  fs.mkdirSync(path.dirname(DECISIONS_FILE), { recursive: true });
  fs.writeFileSync(DECISIONS_FILE, JSON.stringify(log, null, 2));
  res.json({ saved: true, total: log.length });
});

app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(req.method, req.path, err);
  // Upload and body errors carry a 4xx status and are safe to name. Anything else stays generic,
  // with only its type so a report can be traced in the server logs.
  const e = err as { status?: number; statusCode?: number; name?: string; code?: string; type?: string };
  const status = e.status ?? e.statusCode;
  if (status && status >= 400 && status < 500) {
    res.status(status).json({ error: "The request could not be read (" + (e.type ?? e.code ?? e.name ?? status) + ")." });
    return;
  }
  res.status(500).json({ error: "Something went wrong (" + (e.name ?? "Error") + (e.code ? ", " + e.code : "") + ")" });
});

app.listen(PORT, () => {
  console.log(`UAdmit API listening on http://localhost:${PORT}`);
});
