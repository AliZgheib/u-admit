"use client";

import { useEffect, useState } from "react";
import { useConfirm } from "@/components/Confirm";
import { useMe } from "@/components/Shell";
import { json, useApi } from "@/lib/api";
import { CEFR_LEVELS, DOC_LABELS, DOC_TYPES, TEST_INFO, TEST_KEYS, TEST_LABELS, type Language, type ProgramConfig, type ProgramRow, type Requirement } from "@/lib/types";


const num = (v: string): number => (v.trim() === "" || Number.isNaN(Number(v)) ? 0 : Number(v));
const list = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);

// A comma-separated list edited as text. The text stays as typed, so a comma or a space at the end
// is not removed while typing; only the saved list is cleaned up.
function ListField({ value, onChange, rows }: { value: string[]; onChange: (v: string[]) => void; rows?: number }) {
  const [text, setText] = useState(value.join(", "));
  // Follow a change from outside (another program opened), but not this field's own edits.
  useEffect(() => {
    setText((t) => (list(t).join("\n") === value.join("\n") ? t : value.join(", ")));
  }, [value]);
  const change = (v: string) => {
    setText(v);
    onChange(list(v));
  };
  return rows
    ? <textarea rows={rows} value={text} onChange={(e) => change(e.target.value)} />
    : <input value={text} onChange={(e) => change(e.target.value)} />;
}

// The tests of one language, with the minimum score or level for each.
function TestsTable({ c, upd, language }: { c: ProgramConfig; upd: (patch: Partial<ProgramConfig>) => void; language: Language }) {
  return (
    <table>
      <thead><tr><th>Test</th><th>Accepted</th><th>Minimum overall</th><th>Minimum for any single part</th><th>Parts allowed at that minimum</th><th>Result valid for (months)</th></tr></thead>
      <tbody>
        {TEST_KEYS.filter((k) => TEST_INFO[k].language === language).map((key) => {
          const t = c.english.tests[key];
          const cefr = TEST_INFO[key].cefr;
          const level = (v: number | null, none: string, set: (n: number | null) => void) => (
            <select value={v ?? ""} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}>
              {none && <option value="">{none}</option>}
              {CEFR_LEVELS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
            </select>
          );
          const setT = (patch: Partial<typeof t>) => upd({ english: { ...c.english, tests: { ...c.english.tests, [key]: { ...t, ...patch } } } });
          return (
            <tr key={key}>
              <td>{TEST_LABELS[key]}</td>
              <td><input type="checkbox" checked={t.enabled} onChange={(e) => setT({ enabled: e.target.checked })} /></td>
              <td>{cefr ? level(t.minOverall, "", (n) => setT({ minOverall: n ?? 1 })) : <input type="number" step="0.5" value={t.minOverall} onChange={(e) => setT({ minOverall: num(e.target.value) })} />}</td>
              <td>{cefr ? level(t.minBand, "no limit", (n) => setT({ minBand: n })) : <input type="number" step="0.5" value={t.minBand ?? ""} placeholder="no limit" onChange={(e) => setT({ minBand: e.target.value.trim() === "" ? null : num(e.target.value) })} />}</td>
              <td><input type="number" min={0} max={4} value={t.maxAtMin ?? ""} placeholder="no limit" onChange={(e) => setT({ maxAtMin: e.target.value.trim() === "" ? null : num(e.target.value) })} /></td>
              <td>{TEST_INFO[key].neverExpires ? <span className="hint">never expires</span> : <input type="number" min={1} value={t.maxAgeMonths ?? ""} placeholder="program limit" onChange={(e) => setT({ maxAgeMonths: e.target.value.trim() === "" ? null : num(e.target.value) })} />}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Settings() {
  const api = useApi();
  const me = useMe();
  const isAdmin = me?.role === "admin";
  const [confirm, confirmDialog] = useConfirm();
  const [all, setAll] = useState<ProgramRow[]>([]);
  const [row, setRow] = useState<ProgramRow | null>(null);
  const [newName, setNewName] = useState("");
  const [cfg, setCfg] = useState<ProgramConfig | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api<ProgramRow[]>("/programs")
      .then((r) => { setAll(r); setLoaded(true); })
      .catch((e) => setMsg({ kind: "err", text: e.message }));
  }, [api]);

  if (!loaded) return msg ? <div className="msg err">{msg.text}</div> : <div className="empty">Loading...</div>;

  function pick(id: string) {
    const r = all.find((p) => p.id === id);
    if (r) { setRow(r); setCfg(r.config); setMsg(null); }
  }

  async function remove(prog: ProgramRow) {
    const ok = await confirm({
      title: `Delete ${prog.name}?`,
      body: <p>This cannot be undone.</p>,
      action: "Delete program",
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    setMsg(null);
    try {
      await api<unknown>(`/programs/${prog.id}`, { method: "DELETE" });
      setAll(all.filter((x) => x.id !== prog.id));
      setMsg({ kind: "ok", text: "Program deleted." });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not delete" });
    } finally {
      setBusy(false);
    }
  }

  function back() {
    setRow(null);
    setCfg(null);
    setMsg(null);
  }

  async function addProgram() {
    if (!newName.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<ProgramRow>("/programs", json("POST", { name: newName.trim(), copyFromId: row?.id ?? all[0]?.id }));
      setAll([...all, r]);
      setRow(r);
      setCfg(r.config);
      setNewName("");
      setMsg({ kind: "ok", text: "Program added with a copy of the current settings. Edit them and save." });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not add the program" });
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!row) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<ProgramRow>(`/programs/${row!.id}`, json("PUT", cfg));
      setAll(all.map((p) => (p.id === r.id ? r : p)));
      setRow(r);
      setCfg(r.config);
      setMsg({ kind: "ok", text: `Saved as version ${r.version}. New evaluations use these settings. Earlier evaluations keep the settings they used.` });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  if (!row || !cfg) {
    return (
      <>
        {confirmDialog}
        <h1>Programs</h1>
        <p className="sub">The programs at this university and what each one asks for. Pick one to {isAdmin ? "edit" : "view"}.</p>
        {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
        {isAdmin && (
          <div className="panel">
            <div className="body row">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="New program name" style={{ maxWidth: 300 }} />
              <button className="btn" onClick={addProgram} disabled={busy || !newName.trim()}>Add program</button>
            </div>
          </div>
        )}
        <div className="panel">
          <table>
            <thead><tr><th>Program</th><th>Version</th><th>Updated</th><th></th></tr></thead>
            <tbody>
              {all.map((p) => (
                <tr key={p.id}>
                  <td>{p.name}</td>
                  <td>{p.version}</td>
                  <td>{new Date(p.updatedAt).toLocaleDateString()}</td>
                  <td>
                    <button className="btn" onClick={() => pick(p.id)}>{isAdmin ? "Edit" : "View"}</button>
                    {isAdmin && <button className="btn danger" style={{ marginLeft: 8 }} disabled={busy} onClick={() => remove(p)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }

  const c = cfg;
  const upd = (patch: Partial<ProgramConfig>) => setCfg({ ...c, ...patch });

  return (
    <>
      <p style={{ margin: 0 }}><a href="#" onClick={(e) => { e.preventDefault(); back(); }}>&larr; All programs</a></p>
      <h1>{c.programName}</h1>
      <p className="sub">What the program asks for. Version {row.version}. {isAdmin ? "Changes apply to new evaluations." : "Only an admin can change these."}</p>
      {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
      <fieldset disabled={!isAdmin || busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="panel">
          <header><h2>Program</h2></header>
          <div className="body"><label>Name</label><input value={c.programName} onChange={(e) => upd({ programName: e.target.value })} /></div>
        </div>

        <div className="panel">
          <header><h2>Documents</h2></header>
          <div className="body grid2">
            {DOC_TYPES.map((t) => (
              <div key={t}><label>{DOC_LABELS[t]}</label>
                <select value={c.documents[t]} onChange={(e) => upd({ documents: { ...c.documents, [t]: e.target.value as Requirement } })}>
                  <option value="required">Required</option><option value="optional">Optional</option><option value="off">Not asked for</option>
                </select></div>
            ))}
            <p className="hint" style={{ gridColumn: "1 / -1", margin: 0 }}>The settings for a document appear below when it is required or optional. A document that is not asked for is not checked and does not appear in the results. An optional document is checked only when the applicant provides it.</p>
          </div>
        </div>

        {c.documents.statement !== "off" && (
        <div className="panel">
          <header><h2>Statement of interest</h2></header>
          <div className="body">
            <div className="field" style={{ maxWidth: 260 }}><label>Minimum words (0 for no minimum)</label><input type="number" value={c.statement.minWords} onChange={(e) => upd({ statement: { minWords: num(e.target.value) } })} /></div>
          </div>
        </div>
        )}

        {(c.documents.transcript !== "off" || c.documents.degree_certificate !== "off") && (
        <div className="panel">
          <header><h2>Academic record</h2></header>
          <div className="body">
            <div className="row">
              {c.documents.degree_certificate !== "off" && <div><label>Minimum degree length (years)</label><input type="number" value={c.degree.minYears} onChange={(e) => upd({ degree: { ...c.degree, minYears: num(e.target.value) } })} /></div>}
              {c.documents.transcript !== "off" && <><div><label>Minimum average (%)</label><input type="number" value={c.average.minPercent} onChange={(e) => upd({ average: { ...c.average, minPercent: num(e.target.value) } })} /></div>
              <div><label>Same minimum as a GPA out of 4.0</label><input type="number" step="0.1" value={c.average.minGpa4} onChange={(e) => upd({ average: { ...c.average, minGpa4: num(e.target.value) } })} /></div>
              <div><label>Or this average over the last three years (%)</label><input type="number" value={c.average.lastThreeYearsPercent ?? ""} placeholder="not offered" onChange={(e) => upd({ average: { ...c.average, lastThreeYearsPercent: e.target.value.trim() === "" ? null : num(e.target.value) } })} /></div></>}
            </div>
            {c.documents.degree_certificate !== "off" && <div className="field" style={{ marginTop: 12 }}><label>Accepted fields of study (comma separated)</label>
              <ListField rows={2} value={c.degree.relatedFields} onChange={(v) => upd({ degree: { ...c.degree, relatedFields: v } })} />
              <p className="hint">The field on the degree must contain one of these phrases.</p></div>}
          </div>
        </div>
        )}

        {c.documents.transcript !== "off" && (
        <div className="panel">
          <header><h2>Grades in the main subject</h2></header>
          <div className="body">
            <div className="row">
              <div><label>Grade threshold (%)</label><input type="number" value={c.csGrades.threshold} onChange={(e) => upd({ csGrades: { ...c.csGrades, threshold: num(e.target.value) } })} /></div>
              <div><label>Grades allowed below it</label><input type="number" value={c.csGrades.maxBelow} onChange={(e) => upd({ csGrades: { ...c.csGrades, maxBelow: num(e.target.value) } })} /></div>
              <div><label>Which attempt counts for a retaken course</label>
                <select value={c.csGrades.retakePolicy} onChange={(e) => upd({ csGrades: { ...c.csGrades, retakePolicy: e.target.value as ProgramConfig["csGrades"]["retakePolicy"] } })}>
                  <option value="latest">Latest attempt</option><option value="best">Best attempt</option><option value="all">Every attempt</option></select></div>
              <div><label>Failed courses not passed later, allowed</label><input type="number" min={0} value={c.backlogs.maxAllowed ?? ""} placeholder="not checked" onChange={(e) => upd({ backlogs: { maxAllowed: e.target.value.trim() === "" ? null : num(e.target.value) } })} /></div>
            </div>
            <div className="field" style={{ marginTop: 12 }}><label>Course code prefixes for the main subject (comma separated)</label>
              <ListField value={c.csGrades.csCodePrefixes} onChange={(v) => upd({ csGrades: { ...c.csGrades, csCodePrefixes: v } })} />
              <p className="hint">A course counts as the main subject if its code starts with one of these.</p></div>
          </div>
        </div>
        )}

        {c.documents.transcript !== "off" && (
        <div className="panel">
          <header><h2>Core courses</h2>
            <button className="btn small" onClick={() => upd({ coreCourses: { ...c.coreCourses, categories: [...c.coreCourses.categories, { id: `custom_${Date.now()}`, label: "New course", keywords: ["keyword"] }] } })}>Add category</button></header>
          <div className="body">
            <div className="row" style={{ marginBottom: 12 }}>
              <div><label>Minimum grade (%)</label><input type="number" value={c.coreCourses.minPercent} onChange={(e) => upd({ coreCourses: { ...c.coreCourses, minPercent: num(e.target.value) } })} /></div>
              <div><label>Categories that may have no matching course</label><input type="number" value={c.coreCourses.maxMissing} onChange={(e) => upd({ coreCourses: { ...c.coreCourses, maxMissing: num(e.target.value) } })} /></div>
            </div>
            <table>
              <thead><tr><th>Category</th><th>Matches a course title containing (comma separated)</th><th /></tr></thead>
              <tbody>
                {c.coreCourses.categories.map((cat, i) => {
                  const setCat = (patch: Partial<typeof cat>) => upd({ coreCourses: { ...c.coreCourses, categories: c.coreCourses.categories.map((x, j) => (j === i ? { ...x, ...patch } : x)) } });
                  return (
                    <tr key={cat.id}>
                      <td><input value={cat.label} onChange={(e) => setCat({ label: e.target.value })} /></td>
                      <td><ListField value={cat.keywords} onChange={(v) => setCat({ keywords: v })} /></td>
                      <td><button className="btn small" onClick={() => upd({ coreCourses: { ...c.coreCourses, categories: c.coreCourses.categories.filter((_, j) => j !== i) } })}>Remove</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
        )}

        {(c.documents.english_test !== "off" || c.documents.french_test !== "off") && (
        <div className="panel">
          <header><h2>How old a test result may be</h2></header>
          <div className="body">
            <div className="field" style={{ maxWidth: 260 }}><label>Oldest accepted result (months)</label>
              <input type="number" value={c.english.maxAgeMonths} onChange={(e) => upd({ english: { ...c.english, maxAgeMonths: num(e.target.value) } })} /></div>
            <label className="inline"><input type="checkbox" checked={c.english.validAtTermStart} onChange={(e) => upd({ english: { ...c.english, validAtTermStart: e.target.checked } })} /> The result must still be valid when the applicant&apos;s term starts</label>
            {c.english.validAtTermStart && (
              <div className="row" style={{ margin: "10px 0 0" }}>
                {(["winter", "summer", "fall"] as const).map((t) => (
                  <div key={t}><label>{t[0].toUpperCase() + t.slice(1)} term starts in month (1 to 12)</label>
                    <input type="number" min={1} max={12} value={c.termStartMonth[t]} onChange={(e) => upd({ termStartMonth: { ...c.termStartMonth, [t]: num(e.target.value) } })} /></div>
                ))}
              </div>
            )}
            <p className="hint">A test can have its own limit in the tables below. The limit here is used when it does not.</p>
          </div>
        </div>
        )}

        {c.documents.english_test !== "off" && (
        <div className="panel">
          <header><h2>English tests</h2></header>
          <div className="body">
            <TestsTable c={c} upd={upd} language="english" />
            <p className="hint">An applicant meets the requirement if any accepted test passes.</p>
            <div className="field" style={{ marginTop: 12 }}><label>No test needed after a recent degree from these countries (comma separated)</label>
              <ListField rows={3} value={c.english.exemption.countries} onChange={(v) => upd({ english: { ...c.english, exemption: { ...c.english.exemption, countries: v } } })} /></div>
            <div className="field"><label>Only if the degree was taught in English (comma separated)</label>
              <ListField value={c.english.exemption.countriesIfTaughtInEnglish} onChange={(v) => upd({ english: { ...c.english, exemption: { ...c.english.exemption, countriesIfTaughtInEnglish: v } } })} /></div>
            <div className="field" style={{ maxWidth: 260 }}><label>Degree awarded within (years)</label>
              <input type="number" min={1} max={10} value={c.english.exemption.withinYears} onChange={(e) => upd({ english: { ...c.english, exemption: { ...c.english.exemption, withinYears: num(e.target.value) } } })} /></div>
            <p className="hint">Leave both lists empty for no exemption. Names are compared without case or punctuation.</p>
          </div>
        </div>
        )}

        {c.documents.french_test !== "off" && (
        <div className="panel">
          <header><h2>French tests</h2></header>
          <div className="body">
            <TestsTable c={c} upd={upd} language="french" />
            <p className="hint">Levels follow the European scale (A1 to C2). An applicant meets the requirement if any accepted test passes.</p>
          </div>
        </div>
        )}

        {c.documents.reference_letter !== "off" && (
        <div className="panel">
          <header><h2>Reference letters</h2></header>
          <div className="body row">
            <div><label>Minimum reference letters</label><input type="number" value={c.letters.minCount} onChange={(e) => upd({ letters: { ...c.letters, minCount: num(e.target.value) } })} /></div>
          </div>
        </div>
        )}
      </fieldset>
      {isAdmin && <button className="btn primary" disabled={busy} onClick={save}>Save settings</button>}
    </>
  );
}

export default function Page() {
  return <Settings />;
}
