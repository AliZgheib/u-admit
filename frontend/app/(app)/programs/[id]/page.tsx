"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useMe } from "@/components/Shell";
import { PageSkeleton } from "@/components/Skeleton";
import { json, useApi } from "@/lib/api";
import { CEFR_LEVELS, DOC_LABELS, DOC_TYPES, TEST_INFO, TEST_KEYS, TEST_LABELS, type DocType, type Language, type ProgramConfig, type ProgramRow, type Requirement } from "@/lib/types";
import Sources from "@/components/Sources";

// The checks a source can belong to, named as the results name them.
const CHECK_NAMES: Record<string, string> = {
  documents: "Documents asked for",
  names: "Name on documents",
  statement: "Statement of interest",
  degree: "Degree",
  average: "Academic average",
  main_subject_grades: "Main subject grades",
  failed_courses: "Backlogs",
  required_subjects: "Required subjects",
  english: "English tests",
  french: "French tests",
  letters: "Reference letters",
};
const order = (id: string) => { const i = Object.keys(CHECK_NAMES).indexOf(id); return i < 0 ? 99 : i; };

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
    <>
    <p className="hint" style={{ margin: "0 0 8px" }}>Tick the tests this program accepts. An applicant needs to pass one of them.</p>
    <table>
      <thead><tr><th>Test</th><th>Accepted</th><th>Minimum overall</th><th>Minimum in each part</th><th>Parts that may be at the minimum</th></tr></thead>
      <tbody>
        {TEST_KEYS.filter((k) => TEST_INFO[k].language === language).map((key) => {
          const t = c.languageTests.tests[key];
          const cefr = TEST_INFO[key].cefr;
          const level = (v: number | null, none: string, set: (n: number | null) => void) => (
            <select value={v ?? ""} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))}>
              {none && <option value="">{none}</option>}
              {CEFR_LEVELS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
            </select>
          );
          const setT = (patch: Partial<typeof t>) => upd({ languageTests: { ...c.languageTests, tests: { ...c.languageTests.tests, [key]: { ...t, ...patch } } } });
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
    </>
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

  if (!loaded) return <PageSkeleton />;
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
      <div className="field" style={{ maxWidth: 280 }}>
        <label>Results older than this are not accepted (months)</label>
        <input type="number" value={c.languageTests.maxAgeMonths} onChange={(e) => upd({ languageTests: { ...c.languageTests, maxAgeMonths: num(e.target.value) } })} />
      </div>
      <label className="inline">
        <input type="checkbox" checked={c.languageTests.validAtTermStart} onChange={(e) => upd({ languageTests: { ...c.languageTests, validAtTermStart: e.target.checked } })} />
        The result must still be valid when the applicant&apos;s term starts
      </label>
      {c.languageTests.validAtTermStart && (
        <>
          <div className="row" style={{ margin: "10px 0 0" }}>
            {(["winter", "summer", "fall"] as const).map((t) => (
              <div key={t}>
                <label>{t[0].toUpperCase() + t.slice(1)} term starts in month</label>
                <input type="number" min={1} max={12} value={c.termStartMonth[t]} onChange={(e) => upd({ termStartMonth: { ...c.termStartMonth, [t]: num(e.target.value) } })} />
              </div>
            ))}
          </div>
          <p className="hint">Use the month number, 1 to 12.</p>
        </>
      )}
    </>
  );

  // What each document asks for, shown under the document when it is required or optional.
  const details: Partial<Record<DocType, ReactNode>> = {
    statement: (
      <div className="field" style={{ maxWidth: 280 }}>
        <label>Minimum words</label>
        <input type="number" value={c.statement.minWords} onChange={(e) => upd({ statement: { minWords: num(e.target.value) } })} />
        <p className="hint">0 for no minimum.</p>
      </div>
    ),
    degree_certificate: (
      <>
        <div className="field" style={{ maxWidth: 280 }}>
          <label>Minimum degree length (years)</label>
          <input type="number" value={c.degree.minYears} onChange={(e) => upd({ degree: { ...c.degree, minYears: num(e.target.value) } })} />
          <p className="hint">0 for no minimum.</p>
        </div>
        <div className="field" style={{ maxWidth: 280 }}>
          <label>Minimum degree level</label>
          <select value={c.degree.minLevel ?? ""} onChange={(e) => upd({ degree: { ...c.degree, minLevel: (e.target.value || null) as "bachelor" | "master" | null } })}>
            <option value="">Any level</option><option value="bachelor">Bachelor&apos;s</option><option value="master">Master&apos;s</option>
          </select>
          <p className="hint">A degree below this level needs review, for example a bachelor&apos;s for a PhD.</p>
        </div>
        <div className="field">
          <label>Accepted fields of study (comma separated)</label>
          <ListField rows={2} value={c.degree.relatedFields} onChange={(v) => upd({ degree: { ...c.degree, relatedFields: v } })} />
          <p className="hint">The field on the degree must contain one of these words or phrases. Leave empty to accept any field.</p>
        </div>
      </>
    ),
    transcript: (
      <>
        <h3 className="sub-h">Overall average</h3>
        <div className="row">
          <div>
            <label>Minimum average (%)</label>
            <input type="number" value={c.average.minPercent} onChange={(e) => upd({ average: { ...c.average, minPercent: num(e.target.value) } })} />
          </div>
          <div>
            <label>Minimum GPA (out of 4.0)</label>
            <input type="number" step="0.1" value={c.average.minGpa4} onChange={(e) => upd({ average: { ...c.average, minGpa4: num(e.target.value) } })} />
          </div>
          <div>
            <label>Or, over the final years (%)</label>
            <input type="number" value={c.average.lastYearsPercent ?? ""} placeholder="not offered" onChange={(e) => upd({ average: { ...c.average, lastYearsPercent: e.target.value.trim() === "" ? null : num(e.target.value) } })} />
          </div>
          <div>
            <label>Final years counted</label>
            <input type="number" min={1} max={4} value={c.average.lastYears} onChange={(e) => upd({ average: { ...c.average, lastYears: num(e.target.value) } })} />
          </div>
        </div>
        <p className="hint">The transcript&apos;s own scale decides which minimum is used. The average over the final years is a second way to pass when the overall average is too low. Leave it empty if the program does not offer it. Set both minimums to 0 to skip this check.</p>

        <h3 className="sub-h">Main subject courses</h3>
        <div className="field">
          <label>Main subject course codes start with (comma separated)</label>
          <ListField value={c.mainSubject.codePrefixes} onChange={(v) => upd({ mainSubject: { ...c.mainSubject, codePrefixes: v } })} />
          <p className="hint">A course is in the main subject when its code starts with one of these, for example CS or COMP. Leave empty to skip the grade and failed-course checks.</p>
        </div>
        <div className="row">
          <div>
            <label>A low grade is below (%)</label>
            <input type="number" value={c.mainSubject.lowGradeBelow} onChange={(e) => upd({ mainSubject: { ...c.mainSubject, lowGradeBelow: num(e.target.value) } })} />
          </div>
          <div>
            <label>Most low grades allowed</label>
            <input type="number" value={c.mainSubject.maxLowGrades} onChange={(e) => upd({ mainSubject: { ...c.mainSubject, maxLowGrades: num(e.target.value) } })} />
          </div>
          <div>
            <label>Grade used for a retaken course</label>
            <select value={c.mainSubject.retakePolicy} onChange={(e) => upd({ mainSubject: { ...c.mainSubject, retakePolicy: e.target.value as ProgramConfig["mainSubject"]["retakePolicy"] } })}>
              <option value="latest">Latest attempt</option>
              <option value="best">Best attempt</option>
              <option value="all">Every attempt</option>
            </select>
          </div>
          <div>
            <label>Most failed courses allowed</label>
            <input type="number" min={0} value={c.failedCourses.maxAllowed ?? ""} placeholder="not checked" onChange={(e) => upd({ failedCourses: { maxAllowed: e.target.value.trim() === "" ? null : num(e.target.value) } })} />
          </div>
        </div>
        <p className="hint">A failed course counts only if the applicant never passed it on a later attempt. Leave that box empty to skip the check.</p>

        <h3 className="sub-h">Required subjects</h3>
        <p className="hint" style={{ margin: "0 0 10px" }}>Subjects the applicant is expected to have studied. A subject is found when a course title contains one of its words. With no subjects listed, this check is skipped.</p>
        <div className="row" style={{ marginBottom: 12 }}>
          <div>
            <label>Minimum grade in each subject (%)</label>
            <input type="number" value={c.requiredSubjects.minPercent} onChange={(e) => upd({ requiredSubjects: { ...c.requiredSubjects, minPercent: num(e.target.value) } })} />
          </div>
          <div>
            <label>Subjects that may be missing</label>
            <input type="number" value={c.requiredSubjects.maxMissing} onChange={(e) => upd({ requiredSubjects: { ...c.requiredSubjects, maxMissing: num(e.target.value) } })} />
          </div>
        </div>
        {c.requiredSubjects.subjects.length > 0 && (
          <table>
            <thead><tr><th>Subject</th><th>Course title contains (comma separated)</th><th /></tr></thead>
            <tbody>
              {c.requiredSubjects.subjects.map((cat, i) => {
                const setCat = (patch: Partial<typeof cat>) => upd({ requiredSubjects: { ...c.requiredSubjects, subjects: c.requiredSubjects.subjects.map((x, j) => (j === i ? { ...x, ...patch } : x)) } });
                return (
                  <tr key={cat.id}>
                    <td><input value={cat.label} onChange={(e) => setCat({ label: e.target.value })} /></td>
                    <td><ListField value={cat.keywords} onChange={(v) => setCat({ keywords: v })} /></td>
                    <td><button className="btn small" onClick={() => upd({ requiredSubjects: { ...c.requiredSubjects, subjects: c.requiredSubjects.subjects.filter((_, j) => j !== i) } })}>Remove</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <div style={{ marginTop: 10 }}>
          <button className="btn small" onClick={() => upd({ requiredSubjects: { ...c.requiredSubjects, subjects: [...c.requiredSubjects.subjects, { id: `custom_${Date.now()}`, label: "New subject", keywords: ["keyword"] }] } })}>Add subject</button>
        </div>
      </>
    ),
    english_test: (
      <>
        <h3 className="sub-h">Accepted tests</h3>
        <TestsTable c={c} upd={upd} language="english" />

        <h3 className="sub-h">Test exemption</h3>
        <div className="field">
          <label>A recent degree from these countries replaces the test (comma separated)</label>
          <ListField rows={3} value={c.languageTests.exemption.countries} onChange={(v) => upd({ languageTests: { ...c.languageTests, exemption: { ...c.languageTests.exemption, countries: v } } })} />
        </div>
        <div className="field">
          <label>These countries count only if the degree was taught in English (comma separated)</label>
          <ListField value={c.languageTests.exemption.countriesIfTaughtInEnglish} onChange={(v) => upd({ languageTests: { ...c.languageTests, exemption: { ...c.languageTests.exemption, countriesIfTaughtInEnglish: v } } })} />
        </div>
        <div className="field" style={{ maxWidth: 280 }}>
          <label>The degree must be awarded within (years)</label>
          <input type="number" min={1} max={10} value={c.languageTests.exemption.withinYears} onChange={(e) => upd({ languageTests: { ...c.languageTests, exemption: { ...c.languageTests.exemption, withinYears: num(e.target.value) } } })} />
        </div>
        <p className="hint">Leave both lists empty for no exemption. Country names are matched without capital letters or punctuation.</p>

        <h3 className="sub-h">How old a result may be</h3>
        {ageBlock}
      </>
    ),
    french_test: (
      <>
        <h3 className="sub-h">Accepted tests</h3>
        <TestsTable c={c} upd={upd} language="french" />
        <p className="hint">Levels follow the European scale, A1 to C2. A DELF or DALF diploma never expires, so its date is not checked.</p>
        {c.documents.english_test === "off" && (
          <>
            <h3 className="sub-h">How old a result may be</h3>
            {ageBlock}
          </>
        )}
      </>
    ),
    reference_letter: (
      <div className="field" style={{ maxWidth: 280 }}>
        <label>Minimum number of letters</label>
        <input type="number" value={c.letters.minCount} onChange={(e) => upd({ letters: { ...c.letters, minCount: num(e.target.value) } })} />
      </div>
    ),
  };

  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <p style={{ margin: 0 }}><Link href="/programs">&larr; All programs</Link></p>
        {isAdmin && !editing && <button className="btn" onClick={() => { setMsg(null); setEditing(true); }}>Edit</button>}
      </div>
      <h1>{c.programName}</h1>
      <p className="sub">What this program asks applicants for. Version {row.version}. {!isAdmin ? "Only an admin can change these." : editing ? "Changes apply to new evaluations." : "Press Edit to change them."}</p>
      {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}
      <fieldset disabled={!canEdit || busy} style={{ border: 0, padding: 0, margin: 0 }}>
        <div className="panel">
          <header><h2>Program</h2></header>
          <div className="body"><label>Name</label><input value={c.programName} onChange={(e) => upd({ programName: e.target.value })} /></div>
        </div>

        <div className="panel">
          <header><h2>Documents</h2></header>
          <div className="body">
            <p className="hint" style={{ margin: "0 0 14px" }}>Required: always checked. Optional: checked only when the applicant provides it. Not asked for: not checked and left out of the results. Each document you ask for shows its settings below it.</p>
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
      {c.sources && Object.keys(c.sources).length > 0 && (
        <div className="panel" style={{ marginTop: 18 }}>
          <header><h2>Sources</h2></header>
          <div className="body">
            <p className="hint" style={{ margin: "0 0 10px" }}>Where each requirement is published. Each check on the results links to these. They come with the program&apos;s settings and cannot be changed on this page.</p>
            {/* In the order the results show the checks; any other key last. */}
            {Object.entries(c.sources).sort(([a], [b]) => order(a) - order(b)).map(([id, list]) => (
              <div key={id} style={{ marginBottom: 10 }}>
                <strong>{CHECK_NAMES[id] ?? id}</strong>
                <Sources list={list} open />
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

export default function Page() {
  // useSearchParams needs a Suspense boundary.
  return <Suspense fallback={<PageSkeleton />}><Program /></Suspense>;
}
