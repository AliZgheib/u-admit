"use client";

import { Sk } from "@/components/Skeleton";
import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/Confirm";
import { json, useApi, useOpenFile } from "@/lib/api";
import { CEFR_LEVELS, DOC_LABELS, DOC_TYPES, TEST_INFO, TEST_LABELS, type Course, type DocType, type DocumentRow, type EnglishResult, type Facts } from "@/lib/types";

const READABLE: DocType[] = ["transcript", "english_test", "french_test", "degree_certificate"];

// credits and year are absent in readings made before they were added.
type TranscriptRead = { average: { value: number; scale: "percent" | "gpa4" } | null; courses: (Omit<Course, "term" | "credits" | "year"> & { term: string | null; credits?: number | null; year?: number | null })[] };
type EnglishRead = { test: EnglishResult["test"]; overall: number; listening: number | null; reading: number | null; writing: number | null; speaking: number | null; testDate: string | null };
// country, awardedOn and level are absent in readings made before they were added.
type DegreeLevel = "bachelor" | "master" | "doctorate";
type DegreeRead = { title: string; field: string; programYears: number | null; level?: DegreeLevel | null; country?: string | null; awardedOn?: string | null };
const LEVEL_LABELS: Record<DegreeLevel, string> = { bachelor: "Bachelor's", master: "Master's", doctorate: "Doctorate" };

const kb = (n: number) => (n >= 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

// What the reader found, as label and value pairs, so the reviewer can compare it with the document.
function describe(type: DocType, x: unknown): [string, string][] {
  if (type === "transcript") {
    const t = x as TranscriptRead;
    return [
      ["Average", t.average ? `${t.average.value}${t.average.scale === "percent" ? "%" : " (GPA of 4.0)"}` : "not found"],
      ["Courses read", String(t.courses.length)],
      ["Failed", String(t.courses.filter((c) => c.status === "failed").length)],
      ["Withdrawn", String(t.courses.filter((c) => c.status === "withdrawn").length)],
    ];
  }
  if (type === "english_test" || type === "french_test") {
    const e = x as EnglishRead;
    // A French test reports a level, which is stored as its position, so show its name.
    const show = (n: number | null) => (n == null ? "-" : TEST_INFO[e.test]?.cefr ? (CEFR_LEVELS[n - 1] ?? String(n)) : String(n));
    const rows: [string, string][] = [["Test", TEST_LABELS[e.test] ?? e.test], ["Overall", show(e.overall)]];
    if (e.listening != null || e.reading != null || e.writing != null || e.speaking != null) {
      rows.push(["Listening", show(e.listening)], ["Reading", show(e.reading)], ["Writing", show(e.writing)], ["Speaking", show(e.speaking)]);
    }
    rows.push(["Test date", e.testDate ?? "not found"]);
    return rows;
  }
  const d = x as DegreeRead;
  return [
    ["Degree", d.title],
    ["Field", d.field || "not shown"],
    ["Program length", d.programYears ? `${d.programYears} years` : "not stated, check the Degree section"],
    ["Level", d.level ? LEVEL_LABELS[d.level] : "not shown"],
    ["Country", d.country || "not shown"],
    ["Awarded", d.awardedOn || "not shown"],
  ];
}

// Puts a reading into the facts. Each part remembers its file, so applying the same file again replaces
// its values instead of adding a second copy, and removing the file can take them out. Returns null when
// the reading cannot be saved as facts yet.
function applyReading(type: DocType, x: unknown, facts: Facts, docId: string): Facts | null {
  if (type === "transcript") {
    const t = x as TranscriptRead;
    return {
      ...facts,
      transcript: {
        average: t.average ?? undefined,
        // Typed in by staff, not read from the file, so a new reading keeps it.
        lastYearsAverage: facts.transcript?.lastYearsAverage,
        courses: t.courses.map((c) => ({
          code: c.code,
          title: c.title,
          percent: c.percent,
          status: c.status,
          ...(c.term ? { term: c.term } : {}),
          // Kept only when they make sense, so a misread value cannot block saving the facts.
          ...(c.credits != null && c.credits >= 0 ? { credits: c.credits } : {}),
          ...(c.year != null && Number.isInteger(c.year) && c.year >= 1 && c.year <= 8 ? { year: c.year } : {}),
        })),
        sourceDocId: docId,
      },
    };
  }
  if (type === "english_test" || type === "french_test") {
    const e = x as EnglishRead;
    // A diploma such as DELF or DALF never expires, so it can be added without a date.
    if (!e.testDate && !TEST_INFO[e.test]?.neverExpires) return null;
    const parts = e.listening != null && e.reading != null && e.writing != null && e.speaking != null;
    const result: EnglishResult = {
      test: e.test,
      overall: e.overall,
      testDate: e.testDate ?? "",
      sourceDocId: docId,
      ...(parts ? { bands: { listening: e.listening!, reading: e.reading!, writing: e.writing!, speaking: e.speaking! } } : {}),
    };
    return { ...facts, english: [...facts.english.filter((r) => r.sourceDocId !== docId), result] };
  }
  const d = x as DegreeRead;
  // A value the document does not show keeps what staff typed for this same file.
  const same = facts.degree?.sourceDocId === docId ? facts.degree : undefined;
  return {
    ...facts,
    degree: {
      title: d.title,
      field: d.field,
      programYears: d.programYears ?? same?.programYears,
      level: d.level ?? same?.level,
      country: d.country || same?.country,
      // Only a full date can be saved; anything else is left for staff to enter.
      awardedOn: (d.awardedOn && /^\d{4}-\d{2}-\d{2}$/.test(d.awardedOn) ? d.awardedOn : undefined) ?? same?.awardedOn,
      sourceDocId: docId,
    },
  };
}

// True when applying would overwrite values that did not come from this file.
function overwrites(type: DocType, facts: Facts, docId: string): boolean {
  if (type === "transcript") return !!facts.transcript && facts.transcript.sourceDocId !== docId && (facts.transcript.courses.length > 0 || facts.transcript.average !== undefined);
  if (type === "degree_certificate") return !!facts.degree && facts.degree.sourceDocId !== docId;
  return false;
}

export default function Documents({
  applicationId,
  facts,
  setFacts,
  onChanged,
  onUpdated,
  onCount,
  hidden = [],
}: {
  applicationId: string;
  facts: Facts;
  setFacts: (f: Facts) => void;
  onChanged: () => void;
  // Called after an upload or a reading, which can make the latest results out of date. Unlike onChanged,
  // the page must not reload the facts here: they may hold edits that are not saved yet.
  onUpdated?: () => void;
  onCount?: (n: number) => void;
  // Document types the program does not ask for. They are left out of the type list.
  hidden?: DocType[];
}) {
  const api = useApi();
  const openFile = useOpenFile();
  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [docsLoaded, setDocsLoaded] = useState(false);
  const [type, setType] = useState<DocType>("transcript");
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  // Uploading is quick and only holds the Upload button. Reading a file takes longer and runs in the background,
  // so the next file can be uploaded while earlier ones are still being read, and several can be read together.
  const [uploading, setUploading] = useState(false);
  const [working, setWorking] = useState<Record<string, "reading" | "adding" | "removing">>({});
  const mark = (id: string, what?: "reading" | "adding" | "removing") =>
    setWorking((w) => {
      const next = { ...w };
      if (what) next[id] = what;
      else delete next[id];
      return next;
    });
  const factsRef = useRef(facts);
  factsRef.current = facts;
  // Adding readings to the form changes one shared set of facts, so they are added one after another.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());
  const inOrder = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(fn, fn);
    queueRef.current = run.catch(() => undefined);
    return run;
  };
  // Messages stack, so one file's result does not replace another's. A success fades after a few seconds, an error stays until closed.
  const [notes, setNotes] = useState<{ id: number; kind: "ok" | "err"; text: string }[]>([]);
  const noteId = useRef(0);
  const setMsg = (m: { kind: "ok" | "err"; text: string } | null) => {
    if (!m) return;
    const id = ++noteId.current;
    setNotes((n) => [...n.slice(-3), { id, ...m }]);
    if (m.kind === "ok") setTimeout(() => setNotes((n) => n.filter((x) => x.id !== id)), 8000);
  };
  const [confirm, confirmDialog] = useConfirm();
  const [viewId, setViewId] = useState<string | null>(null);
  useEffect(() => {
    if (!viewId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setViewId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewId]);

  const load = useCallback(async () => {
    try {
      const list = await api<DocumentRow[]>(`/applications/${applicationId}/documents`);
      setDocs(list);
      setDocsLoaded(true);
      onCount?.(list.length);
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not load documents" });
    }
  }, [api, applicationId, onCount]);
  useEffect(() => {
    load();
  }, [load]);

  const fail = (e: unknown, fallback: string) => setMsg({ kind: "err", text: e instanceof Error ? e.message : fallback });

  // Puts readings into the form and remembers which file each part came from. Asks first when a reading
  // would replace values that came from another file.
  const addToForm = (list: DocumentRow[]) => inOrder(() => addToFormNow(list));
  async function addToFormNow(list: DocumentRow[]): Promise<{ used: DocumentRow[]; skipped: string[] }> {
    let next = factsRef.current;
    const skipped: string[] = [];
    const used: DocumentRow[] = [];
    for (const d of list) {
      if (overwrites(d.type, next, d.id)) {
        const ok = await confirm({
          title: `Replace the ${DOC_LABELS[d.type].toLowerCase()} values?`,
          body: <p>The form already has values for this. Adding {d.filename} replaces them.</p>,
          action: "Replace",
        });
        if (!ok) continue;
      }
      const r = applyReading(d.type, d.extracted, next, d.id);
      if (!r) {
        skipped.push(d.filename);
        continue;
      }
      next = r;
      used.push(d);
    }
    if (used.length) {
      await api(`/applications/${applicationId}/facts`, json("PUT", next));
      for (const d of used) await api(`/documents/${d.id}/confirm`, json("POST", { confirmed: true }));
      factsRef.current = next;
      setFacts(next);
    }
    return { used, skipped };
  }

  // Reads one file and adds what it found to the form. The reviewer checks the values on the next step.
  async function readAndAdd(row: DocumentRow, lead: string) {
    mark(row.id, "reading");
    let reading: DocumentRow;
    try {
      const r = await api<{ extracted: unknown; holderName: string | null; nameCheck: DocumentRow["nameCheck"] }>(`/documents/${row.id}/extract`, json("POST", {}));
      reading = { ...row, extracted: r.extracted, holderName: r.holderName, nameCheck: r.nameCheck } as DocumentRow;
    } catch (e) {
      mark(row.id);
      await load();
      setMsg({ kind: "err", text: `${lead}The document could not be read: ${e instanceof Error ? e.message : "unknown error"}. Choose Read with AI to try again.` });
      return;
    }
    mark(row.id);
    const { used, skipped } = await addToForm([reading]);
    await load();
    if (skipped.length) setMsg({ kind: "err", text: `${lead}The test date was not found in the document, so enter this result by hand on the next step.` });
    else if (used.length) setMsg({ kind: "ok", text: `${lead}The values are in the form. Check them on the next step.` });
    else setMsg({ kind: "ok", text: `${lead}The values were not added to the form.` });
  }

  async function upload() {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("docType", type);
      form.append("file", file);
      const row = await api<DocumentRow>(`/applications/${applicationId}/documents`, { method: "POST", body: form });
      setFile(null);
      setFileKey((k) => k + 1);
      await load();
      if (READABLE.includes(row.type)) {
        // The file is uploaded. It is read in the background, and the next file can be uploaded now.
        readAndAdd(row, `${row.filename}: uploaded. `)
          .then(() => onUpdated?.())
          .catch((e) => fail(e, "Could not read the document"));
      } else {
        setMsg({ kind: "ok", text: `${row.filename}: uploaded.` });
        // A new file changes what the rules would see, so the page rechecks whether the results are current.
        onUpdated?.();
      }
    } catch (e) {
      fail(e, "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function read(d: DocumentRow) {
    try {
      await readAndAdd(d, `${d.filename}: `);
      onUpdated?.();
    } catch (e) {
      fail(e, "Could not read the document");
    }
  }

  // Adds an earlier reading that was not added yet, for example after declining a replacement.
  async function apply(list: DocumentRow[]) {
    list.forEach((d) => mark(d.id, "adding"));
    try {
      const { used, skipped } = await addToForm(list);
      await load();
      onUpdated?.();
      if (skipped.length) setMsg({ kind: "err", text: `${skipped.join(", ")}: the test date was not found in the document, so enter this result by hand.` });
      else if (used.length) setMsg({ kind: "ok", text: "Added to the form. Check the values on the next step." });
    } catch (e) {
      fail(e, "Could not save the values");
    } finally {
      list.forEach((d) => mark(d.id));
    }
  }

  async function remove(d: DocumentRow) {
    const ok = await confirm({
      title: `Remove ${d.filename}?`,
      body: <p>{d.confirmed ? "The values taken from it are removed from the form too." : "The file is deleted from this application."}</p>,
      action: "Remove file",
      danger: true,
    });
    if (!ok) return;
    mark(d.id, "removing");
    try {
      await api(`/documents/${d.id}`, { method: "DELETE" });
      await load();
      onChanged();
    } catch (e) {
      fail(e, "Could not remove");
    } finally {
      mark(d.id);
    }
  }

  const viewing = docs.find((d) => d.id === viewId) ?? null;

  return (
    <div className="panel">
      <header><h2>Documents</h2><span className="hint">PDF, PNG, JPEG or WEBP, up to 4 MB</span></header>
      <div className="body">
        {confirmDialog}
        {notes.map((n) => (
          <div className={`msg ${n.kind}`} key={n.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", justifyContent: "space-between" }}>
            <span>{n.text}</span>
            <button className="btn small" aria-label="Dismiss" onClick={() => setNotes((all) => all.filter((x) => x.id !== n.id))}>Close</button>
          </div>
        ))}
        <div className="upload">
          <div><label htmlFor="doc-type">Document type</label>
            <select id="doc-type" value={type} onChange={(e) => setType(e.target.value as DocType)}>
              {DOC_TYPES.filter((t) => !hidden.includes(t) || t === type).map((t) => <option key={t} value={t}>{DOC_LABELS[t]}</option>)}
            </select></div>
          <div className="filepick"><label htmlFor="doc-file">File</label>
            <div className="filebox">
              <label htmlFor="doc-file" className="pick">Choose file</label>
              <span className={file ? "" : "none"} title={file?.name}>{file ? file.name : "No file chosen"}</span>
            </div>
            <input id="doc-file" className="sr-only" key={fileKey} type="file" accept="application/pdf,image/png,image/jpeg,image/webp" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
          <button className="btn primary" disabled={!file || uploading} onClick={upload}>{uploading ? "Uploading..." : "Upload"}</button>
        </div>
        {!docsLoaded ? (
          <ul className="docs" aria-hidden="true">
            {[170, 130].map((w) => (
              <li className="doc" key={w}>
                <div className="doc-main">
                  <div className="doc-type"><Sk w={90} /></div>
                  <span className="doc-file"><Sk w={w} /></span>
                </div>
              </li>
            ))}
          </ul>
        ) : docs.length === 0 ? (
          <p className="hint" style={{ marginTop: 14 }}>No documents yet. Upload the transcript and the English test first. The tool reads each one and fills in the facts for you to check.</p>
        ) : (
          <ul className="docs">
            {docs.map((d) => (
              <li className="doc" key={d.id}>
                <div className="doc-main">
                  <div className="doc-type">{DOC_LABELS[d.type]}</div>
                  <button className="doc-file" title={d.filename} onClick={() => openFile(d.id).catch((e) => setMsg({ kind: "err", text: e.message }))}>{d.filename}</button>
                  <div className="hint">{kb(d.sizeBytes)}</div>
                  {working[d.id] === "reading" && <div className="reading" role="status"><i className="spinner" aria-hidden="true" />Reading the document...</div>}
                </div>
                <div className="doc-actions">
                  {READABLE.includes(d.type) && d.extracted != null && !d.confirmed && <button className="btn small primary" disabled={!!working[d.id]} onClick={() => apply([d])}>Add to the form</button>}
                  {READABLE.includes(d.type) && d.extracted != null && <button className="btn small" onClick={() => setViewId(d.id)}>View reading</button>}
                  {READABLE.includes(d.type) && <button className="btn small" disabled={!!working[d.id]} onClick={() => read(d)}>{working[d.id] === "reading" ? "Reading..." : d.extracted != null ? "Read again" : "Read with AI"}</button>}
                  <button className="btn small danger" disabled={!!working[d.id]} onClick={() => remove(d)}>Remove</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {viewing && viewing.extracted != null && (
        <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setViewId(null); }}>
          <div className="modal narrow" role="dialog" aria-modal="true" aria-label="What the tool read">
            <header>
              <h2>{DOC_LABELS[viewing.type]}</h2>
              <button className="btn small" onClick={() => setViewId(null)}>Close</button>
            </header>
            <div className="modal-body">
              <p className="hint" style={{ marginTop: 0 }}>{viewing.filename}</p>
              <div className="read-title">{viewing.confirmed ? "These values are in the form. Choose Read again on the document to refresh them." : "Read by AI, not in the form yet. Check it against the document before adding it."}</div>
              <dl className="read-grid">
                {[...describe(viewing.type, viewing.extracted), ...(viewing.nameCheck ? [["Name on the document", viewing.holderName ?? "not shown"] as [string, string]] : [])].map(([k, v]) => (
                  <div key={k}><dt>{k}</dt><dd>{v}</dd></div>
                ))}
              </dl>
              <div className="row" style={{ marginTop: 16 }}>
                <div className="fit"><button className="btn small" onClick={() => openFile(viewing.id).catch((e) => setMsg({ kind: "err", text: e.message }))}>Open the document</button></div>
                {!viewing.confirmed && <div className="fit"><button className="btn small primary" disabled={!!working[viewing.id]} onClick={async () => { await apply([viewing]); setViewId(null); }}>Add to the form</button></div>}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
