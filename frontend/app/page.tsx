"use client";

import { useEffect, useMemo, useState } from "react";
import { analyzePages, getSamples, saveDecision, uploadProfile } from "@/lib/api";
import type { Analysis, Sample, Status } from "@/lib/types";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" } as Record<string, string>)[c]);
const LABEL: Record<Status, string> = { met: "Appears met", concern: "May not be met", missing: "Not found" };
const ICON: Record<Status, string> = { met: "✓", concern: "!", missing: "?" };
const COLOR: Record<Status, string> = { met: "#16a34a", concern: "#d97706", missing: "#6b7280" };
const DECISIONS = ["Admit", "Admit with conditions", "Request more documents", "Do not admit"];

function Ring({ value, status }: { value: number; status: Status }) {
  const r = 22, c = 2 * Math.PI * r, pct = Math.round(value * 100);
  return (
    <div className="ring" title="How sure the tool is about this status">
      <svg width="56" height="56" viewBox="0 0 56 56">
        <circle cx="28" cy="28" r={r} fill="none" stroke="#e5eaf2" strokeWidth="6" />
        <circle cx="28" cy="28" r={r} fill="none" stroke={COLOR[status]} strokeWidth="6" strokeLinecap="round"
          strokeDasharray={`${(c * pct) / 100} ${c}`} />
      </svg>
      <div className="t">{pct}%</div>
    </div>
  );
}

export default function Page() {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [current, setCurrent] = useState("A");
  const [pasteMode, setPasteMode] = useState(false);
  const [uploadMode, setUploadMode] = useState(false);
  const [pasted, setPasted] = useState("");
  const [uploadedFileName, setUploadedFileName] = useState("");
  const [uploadMessage, setUploadMessage] = useState("");
  const [uploading, setUploading] = useState(false);
  const [pages, setPages] = useState<string[]>([]);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [overview, setOverview] = useState<Record<string, Analysis["summary"]>>({});
  const [verdicts, setVerdicts] = useState<Record<string, "agree" | "disagree" | undefined>>({});
  const [decision, setDecision] = useState("");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState("");
  const [flash, setFlash] = useState<number | null>(null);

  // load the demo applications, and the quick summary of each for the picker
  useEffect(() => {
    (async () => {
      const list = await getSamples();
      setSamples(list);
      const ov: Record<string, Analysis["summary"]> = {};
      for (const s of list) {
        const a = await analyzePages(s.pages);
        ov[s.id] = a.summary;
      }
      setOverview(ov);
      const q = new URLSearchParams(window.location.search).get("s");
      if (q && list.some((s) => s.id === q)) setCurrent(q);
    })();
  }, []);

  useEffect(() => {
    if (pasteMode || uploadMode) return;
    const s = samples.find((x) => x.id === current);
    if (s) load(s.pages);
  }, [samples, current, pasteMode, uploadMode]);

  async function load(p: string[]) {
    setPages(p); setVerdicts({}); setSaved(""); setDecision(""); setNote(""); setAnalysis(null);
    setAnalysis(await analyzePages(p));
  }

  function analyzePasted() {
    const p = pasted.split(/^\s*---\s*$/m).map((x) => x.trim()).filter(Boolean);
    if (p.length) load(p);
  }

  async function handleProfileUpload(file: File) {
    setUploading(true);
    setUploadMessage("");
    try {
      const result = await uploadProfile(file);
      setUploadedFileName(result.fileName);
      setUploadMessage(`Loaded ${result.fileName} (${result.sheetCount} sheet${result.sheetCount === 1 ? "" : "s"}).`);
      await load(result.pages);
    } catch (error) {
      setUploadedFileName("");
      setUploadMessage(error instanceof Error ? error.message : "The profile could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!decision) return setSaved("Choose a decision first.");
    const source = uploadMode
      ? `uploaded: ${uploadedFileName || "student profile"}`
      : pasteMode
        ? "pasted"
        : `student ${current}`;
    const body = { source, decision, note, verdicts };
    const r = await saveDecision(body);
    setSaved(`Decision saved (${r.total} logged).`);
  }

  const html = useMemo(() => {
    const marks: Record<number, { s: string; status: Status }[]> = {};
    if (analysis) for (const r of analysis.results) for (const p of r.passages) {
      (marks[p.page] = marks[p.page] || []).push({ s: p.sentence, status: r.status });
    }
    return pages.map((text, i) => {
      let h = esc(text);
      const done = new Set();
      for (const m of marks[i + 1] || []) {
        if (done.has(m.s)) continue;
        done.add(m.s);
        const safe = esc(m.s);
        h = h.replace(safe, `<mark class="m-${m.status === "met" ? "met" : "concern"}">${safe}</mark>`);
      }
      return h;
    });
  }, [pages, analysis]);

  function jump(page: number) {
    document.getElementById(`page-${page}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlash(page);
    setTimeout(() => setFlash(null), 1500);
  }
  const toggle = (id: string, v: "agree" | "disagree") => setVerdicts((x) => ({ ...x, [id]: x[id] === v ? undefined : v }));
  const sum = analysis?.summary;

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div className="eyebrow">University Admission Made Easy</div>
          <h1>UAdmit <span className="badge">prototype</span></h1>
          <p>Pre-screening of an application against the public admission requirements for the Master of Applied Computing at the University of Windsor. For each requirement it shows what was found, how confident the tool is, and where in the file it came from. Internal criteria, such as adjusting grades for the applicant's home country or university, are not covered. The tool gives feedback only. The reviewer decides.</p>
        </div>
      </section>

      <div className="wrap">
        <div className="picker">
          {samples.map((s) => {
            const o = overview[s.id];
            const worst = !o ? "#c3cbd8" : o.missing + o.concern === 0 ? COLOR.met : o.concern + o.missing >= 4 ? COLOR.concern : COLOR.missing;
            return (
              <button key={s.id} className={`tab ${!pasteMode && !uploadMode && current === s.id ? "on" : ""}`}
                onClick={() => { setPasteMode(false); setUploadMode(false); setCurrent(s.id); }}>
                <span className="dot" style={{ background: worst }} />
                <span><span className="name">{s.title.replace(/ \(.*\)/, "")}</span><br /><span className="sub">{s.title.match(/\((.*)\)/)?.[1]}</span></span>
              </button>
            );
          })}
          <button className={`tab ${pasteMode ? "on" : ""}`} onClick={() => { setPasteMode(true); setUploadMode(false); }}>
            <span className="dot" style={{ background: "#c3cbd8" }} />
            <span><span className="name">Paste an application</span><br /><span className="sub">your own text</span></span>
          </button>
          <button className={`tab ${uploadMode ? "on" : ""}`} onClick={() => { setUploadMode(true); setPasteMode(false); }}>
            <span className="dot" style={{ background: "#c3cbd8" }} />
            <span><span className="name">Upload student profile</span><br /><span className="sub">CSV or Excel</span></span>
          </button>
        </div>

        {pasteMode && (
          <div className="panel paste" style={{ marginTop: 14 }}>
            <p>Paste the application text. Put a line with --- between pages. It is analyzed in memory and not stored.</p>
            <textarea value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"Page 1 text...\n---\nPage 2 text..."} />
            <button className="go" onClick={analyzePasted}>Analyze</button>
          </div>
        )}

        {uploadMode && (
          <div className="panel upload" style={{ marginTop: 14 }}>
            <p>Upload a student profile in CSV or Excel format. The file is converted to pages and analyzed in memory.</p>
            <label className="upload-control">
              <span>Choose CSV or Excel file</span>
              <input
                type="file"
                accept=".csv,.xlsx,.xls,text/csv"
                disabled={uploading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void handleProfileUpload(file);
                  event.target.value = "";
                }}
              />
            </label>
            {uploadMessage && <p className="upload-message">{uploadMessage}</p>}
          </div>
        )}

        <div className="stats">
          <div className="stat met"><span className="bar" /><div><div className="num">{sum?.met ?? "-"}</div><div className="lbl">appear met</div></div></div>
          <div className="stat concern"><span className="bar" /><div><div className="num">{sum?.concern ?? "-"}</div><div className="lbl">may not be met</div></div></div>
          <div className="stat missing"><span className="bar" /><div><div className="num">{sum?.missing ?? "-"}</div><div className="lbl">not found</div></div></div>
        </div>

        <div className="grid">
          <section className="panel">
            <header><h2>Application</h2><span className="meta">{pages.length} pages</span></header>
            <div className="doc">
              {pages.length === 0 && <div className="empty">Choose an application above.</div>}
              {html.map((h, i) => (
                <div className={`sheet ${flash === i + 1 ? "flash" : ""}`} id={`page-${i + 1}`} key={i}>
                  <span className="pno">PAGE {i + 1}</span>
                  <span dangerouslySetInnerHTML={{ __html: h }} />
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <header><h2>Requirements</h2><span className="meta">click a page to jump to it</span></header>
            <div className="cards">
              {analysis?.results.map((r) => (
                <article className={`card ${r.status}`} key={r.id}>
                  <div>
                    <h3>{r.label}</h3>
                    <p className="rule">{r.rule}</p>
                    <span className={`status ${r.status}`}>{ICON[r.status]} {LABEL[r.status]}</span>
                    <p className="found">Found: <b>{r.value}</b></p>
                    {r.passages.length > 0 && (
                      <>
                        <div className="chips">
                          {[...new Set(r.passages.map((p) => p.page))].map((pg) => (
                            <span className="chip" key={pg} onClick={() => jump(pg)}>Page {pg}</span>
                          ))}
                        </div>
                        <p className="quote">“{r.passages[0].sentence}”</p>
                      </>
                    )}
                  </div>
                  <Ring value={r.confidence} status={r.status} />
                  <div className="verdict">
                    <span>Is the tool right?</span>
                    <button className={`btn ${verdicts[r.id] === "agree" ? "on-agree" : ""}`} onClick={() => toggle(r.id, "agree")}>Yes</button>
                    <button className={`btn ${verdicts[r.id] === "disagree" ? "on-disagree" : ""}`} onClick={() => toggle(r.id, "disagree")}>No</button>
                  </div>
                </article>
              ))}
            </div>

            <div className="decision">
              <h2>Reviewer decision</h2>
              <p>The tool does not decide. Choose the outcome and add a reason if you like.</p>
              <div className="seg">
                {DECISIONS.map((d) => (
                  <button key={d} className={decision === d ? "on" : ""} onClick={() => setDecision(d)}>{d}</button>
                ))}
              </div>
              <textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" />
              <button className="save" onClick={save}>Save decision</button>
              <p className="saved">{saved}</p>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
