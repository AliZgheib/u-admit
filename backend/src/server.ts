import express from "express";
import cors from "cors";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import * as XLSX from "xlsx";
import { analyze } from "./lib/analyzer.js";
import { SAMPLES } from "./data/samples.js";

const app = express();
const PORT = Number(process.env.PORT) || 4000;
const ORIGIN = process.env.FRONTEND_ORIGIN || "http://localhost:3000";
const DECISIONS_FILE = path.join(process.cwd(), "data", "decisions.json");

app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: "5mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    const allowed = /\.(csv|xlsx|xls)$/i.test(file.originalname);
    if (allowed) {
      callback(null, true);
      return;
    }
    callback(new Error("Only CSV and Excel (.xls, .xlsx) files are allowed"));
  },
});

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

app.post("/api/upload-profile", upload.single("profile"), (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "A CSV or Excel profile file is required" });
    return;
  }

  try {
    const workbook = XLSX.read(req.file.buffer, { type: "buffer", cellDates: true });
    const pages: string[] = [];

    for (const sheetName of workbook.SheetNames) {
      const sheet = workbook.Sheets[sheetName];
      if (!sheet) continue;

      const rows = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
        header: 1,
        defval: "",
        raw: false,
      });
      if (!rows.length) continue;

      const pageLines = rows
        .filter((row) => row.some((value) => String(value).trim()))
        .map((row) => row
          .map((value) => String(value ?? "").trim())
          .filter(Boolean)
          .join(" | "));

      if (pageLines.length) pages.push(`${sheetName}\n${pageLines.join("\n")}`);
    }

    if (!pages.length) {
      res.status(400).json({ error: "The uploaded file contains no data rows" });
      return;
    }

    res.json({
      fileName: req.file.originalname,
      sheetCount: workbook.SheetNames.length,
      pages,
    });
  } catch {
    res.status(400).json({ error: "The uploaded profile could not be read" });
  }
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

app.listen(PORT, () => {
  console.log(`UAdmit API listening on http://localhost:${PORT}`);
});
