"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useMe } from "@/components/Shell";
import { json, useApi } from "@/lib/api";
import { CEFR_LEVELS, DOC_LABELS, DOC_TYPES, TEST_INFO, TEST_KEYS, TEST_LABELS, type DocType, type Language, type ProgramConfig, type ProgramRow, type Requirement } from "@/lib/types";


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
      <thead><tr><th>Test</th><th>Accepted (one passing test is enough)</th><th>Minimum overall</th><th>Minimum for any single part</th><th>Parts allowed at that minimum</th></tr></thead>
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
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Program() {
  const api = useApi();
  const { id } = useParams<{ id: string }>();
  const me = useMe();
  const isAdmin = me?.role === "admin";
  // A program opens to read. An admin presses Edit to change it, or arrives with ?edit from a menu or after adding one.
  const [editing, setEditing] = useState(useSearchParams().has("edit"));
  const canEdit = isAdmin && editing;
  const [row, setRow] = useState<ProgramRow | null>(null);
  const [cfg, setCfg] = useState<ProgramConfig | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    api<ProgramRow[]>("/programs")
      .then((all) => {
        const r = all.find((p) => p.id === id);
        if (r) {
          setRow(r);
          setCfg(r.config);
          // A notice left by the list page after adding or duplicating a program, shown once.
          const notice = sessionStorage.getItem("programNotice");
          if (notice) {
            sessionStorage.removeItem("programNotice");
            setMsg({ kind: "ok", text: notice });
          }
        }
        setLoaded(true);
      })
      .catch((e) => { setMsg({ kind: "err", text: e.message }); setLoaded(true); });
  }, [api, id]);

  if (!loaded) return <div className="empty">Loading...</div>;
  if (!row || !cfg) {
    return (
      <>
        <p style={{ margin: 0 }}><Link href="/programs">&larr; All programs</Link></p>
        <h1>Program not found</h1>
        {msg ? <div className="msg err">{msg.text}</div> : <p className="sub">This program does not exist, or it belongs to another university.</p>}
      </>
    );
  }

  async function save() {
    if (!row) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<ProgramRow>(`/programs/${row!.id}`, json("PUT", cfg));
      setRow(r);
      setCfg(r.config);
      setEditing(false);
      setMsg({ kind: "ok", text: `Saved as version ${r.version}. New evaluations use these settings. Earlier evaluations keep the settings they used.` });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not save" });
    } finally {
      setBusy(false);
    }
  }

  const c = cfg;
  const upd = (patch: Partial<ProgramConfig>) => setCfg({ ...c, ...patch });
  // Shared by the English and French tests: shown under the English test, or under the French test when English is not asked for.
  const ageBlock = (
    <>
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
    </>
  );

  // What each document asks for, shown under the document when it is required or optional.
  const details: Partial<Record<DocType, ReactNode>> = {
    statement: (
      <>
            <div className="field" style={{ maxWidth: 260 }}><label>Minimum words (0 for no minimum)</label><input type="number" value={c.statement.minWords} onChange={(e) => upd({ statement: { minWords: num(e.target.value) } })} /></div>
      </>
    ),
    degree_certificate: (
      <>
        <div className="row">              <div><label>Minimum degree length (years, 0 for no minimum)</label><input type="number" value={c.degree.minYears} onChange={(e) => upd({ degree: { ...c.degree, minYears: num(e.target.value) } })} /></div></div>
        <div className="field" style={{ marginTop: 12 }}><label>Accepted fields of study (comma separated)</label>
              <ListField rows={2} value={c.degree.relatedFields} onChange={(v) => upd({ degree: { ...c.degree, relatedFields: v } })} />
              <p className="hint">The field on the degree must contain one of these phrases. Leave it empty to accept any field.</p></div>
      </>
    ),
    transcript: (
      <>
        <h3 className="sub-h">Average</h3>
        <div className="row"><><div><label>Minimum average (%, 0 for no minimum)</label><input type="number" value={c.average.minPercent} onChange={(e) => upd({ average: { ...c.average, minPercent: num(e.target.value) } })} /></div>
              <div><label>Same minimum as a GPA out of 4.0</label><input type="number" step="0.1" value={c.average.minGpa4} onChange={(e) => upd({ average: { ...c.average, minGpa4: num(e.target.value) } })} /></div>
              <div><label>Or this average over the last three years (%)</label><input type="number" value={c.average.lastThreeYearsPercent ?? ""} placeholder="not offered" onChange={(e) => upd({ average: { ...c.average, lastThreeYearsPercent: e.target.value.trim() === "" ? null : num(e.target.value) } })} /></div></></div>
        <h3 className="sub-h">Grades in the main subject</h3>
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
              <p className="hint">A course counts as the main subject if its code starts with one of these. Leave it empty to skip the grade and failed-course checks.</p></div>
        <h3 className="sub-h">Core courses</h3>
        <p className="hint" style={{ margin: "0 0 8px" }}>List the courses the program expects. With none listed, this check is skipped.</p>
        <div style={{ marginBottom: 10 }}><button className="btn small" onClick={() => upd({ coreCourses: { ...c.coreCourses, categories: [...c.coreCourses.categories, { id: `custom_${Date.now()}`, label: "New course", keywords: ["keyword"] }] } })}>Add category</button></div>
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
      </>
    ),
    english_test: (
      <>
        <h3 className="sub-h">Accepted tests</h3>
            <TestsTable c={c} upd={upd} language="english" />
            <div className="field" style={{ marginTop: 12 }}><label>No test needed after a recent degree from these countries (comma separated)</label>
              <ListField rows={3} value={c.english.exemption.countries} onChange={(v) => upd({ english: { ...c.english, exemption: { ...c.english.exemption, countries: v } } })} /></div>
            <div className="field"><label>Only if the degree was taught in English (comma separated)</label>
              <ListField value={c.english.exemption.countriesIfTaughtInEnglish} onChange={(v) => upd({ english: { ...c.english, exemption: { ...c.english.exemption, countriesIfTaughtInEnglish: v } } })} /></div>
            <div className="field" style={{ maxWidth: 260 }}><label>Degree awarded within (years)</label>
              <input type="number" min={1} max={10} value={c.english.exemption.withinYears} onChange={(e) => upd({ english: { ...c.english, exemption: { ...c.english.exemption, withinYears: num(e.target.value) } } })} /></div>
            <p className="hint">Leave both lists empty for no exemption. Names are compared without case or punctuation.</p>
        <h3 className="sub-h">How old a result may be</h3>
        {ageBlock}
      </>
    ),
    french_test: (
      <>
        <h3 className="sub-h">Accepted tests</h3>
            <TestsTable c={c} upd={upd} language="french" />
            <p className="hint">Levels follow the European scale (A1 to C2). A DELF or DALF diploma never expires, so its date is not checked.</p>
        {c.documents.english_test === "off" && <><h3 className="sub-h">How old a result may be</h3>{ageBlock}</>}
      </>
    ),
    reference_letter: (
      <>
            <div><label>Minimum reference letters</label><input type="number" value={c.letters.minCount} onChange={(e) => upd({ letters: { ...c.letters, minCount: num(e.target.value) } })} /></div>
      </>
    ),
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <p style={{ margin: 0 }}><Link href="/programs">&larr; All programs</Link></p>
        {isAdmin && !editing && <button className="btn" onClick={() => { setMsg(null); setEditing(true); }}>Edit</button>}
      </div>
      <h1>{c.programName}</h1>
      <p className="sub">What the program asks for. Version {row.version}. {!isAdmin ? "Only an admin can change these." : editing ? "Changes apply to new evaluations." : "Press Edit to change them."}</p>
      {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
      <fieldset disabled={!canEdit || busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="panel">
          <header><h2>Program</h2></header>
          <div className="body"><label>Name</label><input value={c.programName} onChange={(e) => upd({ programName: e.target.value })} /></div>
        </div>

        <div className="panel">
          <header><h2>Documents</h2></header>
          <div className="body">
            <p className="hint" style={{ margin: "0 0 14px" }}>Set each document. A document that is required or optional shows its settings under it. A document that is not asked for is not checked and does not appear in the results. An optional document is checked only when the applicant provides it.</p>
            {DOC_TYPES.map((t) => (
              <div className="doc-setting" key={t}>
                <div className="doc-head"><label htmlFor={`req-${t}`}>{DOC_LABELS[t]}</label>
                  <select id={`req-${t}`} value={c.documents[t]} onChange={(e) => upd({ documents: { ...c.documents, [t]: e.target.value as Requirement } })}>
                    <option value="required">Required</option><option value="optional">Optional</option><option value="off">Not asked for</option>
                  </select></div>
                {c.documents[t] !== "off" && details[t] && <div className="doc-details">{details[t]}</div>}
              </div>
            ))}
          </div>
        </div>
      </fieldset>
      {canEdit && (
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn primary" disabled={busy} onClick={save}>Save settings</button>
          <button className="btn" disabled={busy} onClick={() => { setCfg(row.config); setEditing(false); setMsg(null); }}>Cancel</button>
        </div>
      )}
    </>
  );
}

export default function Page() {
  // useSearchParams needs a Suspense boundary.
  return <Suspense fallback={<div className="empty">Loading...</div>}><Program /></Suspense>;
}
