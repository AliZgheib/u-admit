"use client";

import { useCallback, useEffect, useState } from "react";
import { json, useApi, useOpenFile } from "@/lib/api";
import { DOC_LABELS, DOC_TYPES, type Course, type DocType, type DocumentRow, type EnglishResult, type Facts } from "@/lib/types";

const READABLE: DocType[] = ["transcript", "english_test", "degree_certificate"];

type TranscriptRead = { average: { value: number; scale: "percent" | "gpa4" } | null; courses: (Omit<Course, "term"> & { term: string | null })[] };
type EnglishRead = { test: EnglishResult["test"]; overall: number; listening: number | null; reading: number | null; writing: number | null; speaking: number | null; testDate: string | null };
type DegreeRead = { title: string; field: string; programYears: number | null };

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// What the reader found, in words, so the reviewer can compare it with the document before using it.
function describe(type: DocType, x: unknown): string[] {
  if (type === "transcript") {
    const t = x as TranscriptRead;
    return [
      t.average ? `Average: ${t.average.value}${t.average.scale === "percent" ? "%" : " (GPA of 4.0)"}` : "No overall average found",
      `${t.courses.length} courses read (${t.courses.filter((c) => c.status === "failed").length} failed, ${t.courses.filter((c) => c.status === "withdrawn").length} withdrawn)`,
    ];
  }
  if (type === "english_test") {
    const e = x as EnglishRead;
    return [`${e.test.toUpperCase()} overall ${e.overall}`, `Listening ${e.listening ?? "-"}, reading ${e.reading ?? "-"}, writing ${e.writing ?? "-"}, speaking ${e.speaking ?? "-"}`, `Test date ${e.testDate ?? "not found"}`];
  }
  const d = x as DegreeRead;
  return [`${d.title}, ${d.field || "no field shown"}`, d.programYears ? `${d.programYears} years` : "Program length not stated. Check it in the Degree section."];
}

// Puts a reading into the facts form. The reviewer still edits and confirms before evaluating.
function applyReading(type: DocType, x: unknown, facts: Facts): Facts {
  const documents = facts.documents.includes(type) ? facts.documents : [...facts.documents, type];
  if (type === "transcript") {
    const t = x as TranscriptRead;
    return {
      ...facts,
      documents,
      transcript: {
        average: t.average ?? undefined,
        courses: t.courses.map((c) => ({ code: c.code, title: c.title, percent: c.percent, status: c.status, ...(c.term ? { term: c.term } : {}) })),
      },
    };
  }
  if (type === "english_test") {
    const e = x as EnglishRead;
    const parts = e.listening != null && e.reading != null && e.writing != null && e.speaking != null;
    const result: EnglishResult = {
      test: e.test,
      overall: e.overall,
      testDate: e.testDate ?? "",
      ...(parts ? { bands: { listening: e.listening!, reading: e.reading!, writing: e.writing!, speaking: e.speaking! } } : {}),
    };
    return { ...facts, documents, english: [...facts.english, result] };
  }
  const d = x as DegreeRead;
  return { ...facts, documents, degree: { title: d.title, field: d.field, programYears: d.programYears ?? facts.degree?.programYears ?? 4 } };
}

export default function Documents({ applicationId, facts, setFacts }: { applicationId: string; facts: Facts; setFacts: (f: Facts) => void }) {
  const api = useApi();
  const openFile = useOpenFile();
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [type, setType] = useState<DocType>("transcript");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [busy, setBusy] = useState<string>("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      setDocs(await api<DocumentRow[]>(`/applications/${applicationId}/documents`));
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not load documents" });
    }
  }, [api, applicationId]);
  useEffect(() => {
    load();
  }, [load]);

  async function upload() {
    if (!file) return;
    setBusy("upload");
    setMsg(null);
    try {
      const form = new FormData();
      form.append("docType", type);
      form.append("file", file);
      await api(`/applications/${applicationId}/documents`, { method: "POST", body: form });
      setFile(null);
      setFileKey((k) => k + 1);
      if (!facts.documents.includes(type)) setFacts({ ...facts, documents: [...facts.documents, type] });
      await load();
      setMsg({ kind: "ok", text: "Uploaded." });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Upload failed" });
    } finally {
      setBusy("");
    }
  }

  async function read(d: DocumentRow) {
    setBusy(d.id);
    setMsg(null);
    try {
      await api(`/documents/${d.id}/extract`, json("POST", {}));
      await load();
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not read the document" });
    } finally {
      setBusy("");
    }
  }

  async function remove(d: DocumentRow) {
    if (!window.confirm(`Remove ${d.filename}?`)) return;
    setBusy(d.id);
    try {
      await api(`/documents/${d.id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not remove" });
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="panel">
      <header><h2>Documents</h2><span className="hint">PDF, PNG, JPEG or WEBP, up to 4 MB</span></header>
      <div className="body">
        {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
        <div className="row">
          <div><label>Document type</label>
            <select value={type} onChange={(e) => setType(e.target.value as DocType)}>
              {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_LABELS[t]}</option>)}
            </select></div>
          <div><label>File</label>
            <input key={fileKey} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          <div className="fit"><button className="btn primary" disabled={!file || busy === "upload"} onClick={upload}>{busy === "upload" ? "Uploading..." : "Upload"}</button></div>
        </div>
        {docs.length === 0 ? (
          <p className="hint" style={{ marginTop: 14 }}>No documents yet. Upload the transcript and the English test first. The tool reads them and fills in the facts below.</p>
        ) : (
          <table style={{ marginTop: 14 }}>
            <thead><tr><th>Type</th><th>File</th><th /></tr></thead>
            <tbody>
              {docs.map((d) => (
                <tr key={d.id}>
                  <td style={{ verticalAlign: "top" }}>{DOC_LABELS[d.type]}</td>
                  <td>
                    <button className="btn small" style={{ border: 0, padding: 0, background: "none", color: "var(--blue)" }} onClick={() => openFile(d.id).catch((e) => setMsg({ kind: "err", text: e.message }))}>{d.filename}</button>
                    <div className="hint">{kb(d.sizeBytes)}</div>
                    {d.extracted != null && READABLE.includes(d.type) && (
                      <div className="msg info" style={{ margin: "8px 0 0" }}>
                        {describe(d.type, d.extracted).map((l, i) => <div key={i}>{l}</div>)}
                        <button className="btn small" style={{ marginTop: 8 }} onClick={() => { setFacts(applyReading(d.type, d.extracted, facts)); setMsg({ kind: "ok", text: "Filled in below. Check it against the document, fix anything wrong, then choose Save and evaluate." }); }}>Use these values</button>
                      </div>
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap", verticalAlign: "top" }}>
                    {READABLE.includes(d.type) && <button className="btn small" disabled={busy === d.id} onClick={() => read(d)}>{busy === d.id ? "Reading..." : d.extracted != null ? "Read again" : "Read with AI"}</button>}{" "}
                    <button className="btn small" disabled={busy === d.id} onClick={() => remove(d)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
