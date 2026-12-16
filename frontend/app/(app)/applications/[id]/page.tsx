"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import Documents from "@/components/Documents";
import Sources from "@/components/Sources";
import IntakeFields from "@/components/IntakeFields";
import { PageSkeleton } from "@/components/Skeleton";
import { json, useApi } from "@/lib/api";
import { joinIntake, splitIntake } from "@/lib/intake";
import {
  counts,
  summaryText,
  OUTCOMES,
  OUTCOME_LABELS,
  CEFR_LEVELS,
  TEST_INFO,
  TEST_LABELS,
  testsFor,
  type DocType,
  type Requirement,
  type ApplicationRow,
  type Course,
  type DecisionRow,
  type EnglishResult,
  type EvaluationRow,
  type Facts,
  type Outcome,
  type TestKey,
} from "@/lib/types";

const num = (v: string): number | undefined => (v.trim() === "" || Number.isNaN(Number(v)) ? undefined : Number(v));
const STATUS_TEXT = { met: "Appears met", concern: "Needs review", missing: "Not found", unclear: "Needs review" } as const;

// "CSCI350, Data Structures, 78"  or  "CSCI250, Intro to Programming, W"
function parseCourses(text: string): Course[] {
  const out: Course[] = [];
  for (const line of text.split("\n")) {
    const parts = line.split(/[,\t;]/).map((p) => p.trim());
    if (parts.length < 3 || !parts[0]) continue;
    const raw = parts[parts.length - 1];
    const title = parts.slice(1, -1).join(", ");
    if (/^(w|aw|withdrawn)$/i.test(raw)) out.push({ code: parts[0], title, percent: null, status: "withdrawn" });
    else {
      const n = Number(raw.replace("%", ""));
      if (!Number.isNaN(n)) out.push({ code: parts[0], title, percent: n, status: n < 60 ? "failed" : "completed" });
    }
  }
  return out;
}

function Page_() {
  const api = useApi();
  const { id } = useParams<{ id: string }>();
  const [app, setApp] = useState<ApplicationRow | null>(null);
  const [facts, setFacts] = useState<Facts | null>(null);
  const [evals, setEvals] = useState<EvaluationRow[]>([]);
  const [decs, setDecs] = useState<DecisionRow[]>([]);
  // What changed since the latest evaluation, so old results are not taken for current ones. null: never evaluated.
  const [changed, setChanged] = useState<{ facts: boolean; settings: boolean } | null>(null);
  const [programVersion, setProgramVersion] = useState(0);
  const [programName, setProgramName] = useState("");
  const [statementMinWords, setStatementMinWords] = useState(0);
  // The final years the program's second average route covers; null when it has no such route.
  const [lastYears, setLastYears] = useState<number | null>(null);
  // The tests this program asks for: those of each language whose document is not "Not asked for".
  const [intakeTerm, setIntakeTerm] = useState("");
  const [intakeYear, setIntakeYear] = useState("");
  const [notAsked, setNotAsked] = useState<DocType[]>([]);
  // A section of facts follows its document's setting: shown when the document is required or optional.
  const asked = (t: DocType) => !notAsked.includes(t);
  const [testOptions, setTestOptions] = useState<TestKey[]>(["ielts", "toefl", "toefl_2026", "duolingo", "pearson"]);
  const [step, setStep] = useState(0);
  const [docCount, setDocCount] = useState<number | null>(null);
  const stepStarted = useRef(false);
  const go = (i: number) => { setStep(i); setMsg(null); window.scrollTo(0, 0); };
  const [coursesOpen, setCoursesOpen] = useState(false);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  useEffect(() => {
    if (!coursesOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setCoursesOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [coursesOpen]);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState("");
  const [verdicts, setVerdicts] = useState<Record<string, boolean>>({});
  const [outcome, setOutcome] = useState<Outcome | "">("");
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await api<{ application: ApplicationRow; program: { id: string; name: string; version: number; documents: Record<DocType, Requirement>; statementMinWords: number; lastYears: number | null } | null; evaluations: EvaluationRow[]; decisions: DecisionRow[]; changedSince: { facts: boolean; settings: boolean } | null }>(`/applications/${id}`);
      setApp(d.application);
      const split = splitIntake(d.application.intake);
      setIntakeTerm(split.term);
      setIntakeYear(split.year);
      setFacts(d.application.facts);
      setEvals(d.evaluations);
      setDecs(d.decisions);
      setChanged(d.changedSince);
      setProgramVersion(d.program?.version ?? 0);
      setProgramName(d.program?.name ?? "");
      setStatementMinWords(d.program?.statementMinWords ?? 0);
      setLastYears(d.program?.lastYears ?? null);
      if (d.program) {
        setTestOptions(testsFor(d.program.documents));
        setNotAsked((Object.keys(d.program.documents) as DocType[]).filter((t) => d.program!.documents[t] === "off"));
      }
      if (!stepStarted.current) {
        stepStarted.current = true;
        setStep(d.evaluations.length > 0 ? 2 : 0);
      }
      const files = await api<unknown[]>(`/applications/${id}/documents`);
      setDocCount(files.length);
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Failed to load" });
    }
  }, [api, id]);
  useEffect(() => {
    load();
  }, [load]);
  // Rechecks the evaluations and whether they are current, leaving the facts in the form as they are.
  const refreshStatus = useCallback(async () => {
    try {
      const d = await api<{ evaluations: EvaluationRow[]; decisions: DecisionRow[]; changedSince: { facts: boolean; settings: boolean } | null; program: { version: number } | null }>(`/applications/${id}`);
      setEvals(d.evaluations);
      setDecs(d.decisions);
      setChanged(d.changedSince);
      setProgramVersion(d.program?.version ?? 0);
    } catch {
      // The next full load shows any error.
    }
  }, [api, id]);

  if (!app || !facts) return msg ? <div className="msg err">{msg.text}</div> : <PageSkeleton />;

  const set = (patch: Partial<Facts>) => setFacts({ ...facts, ...patch });
  const tr = facts.transcript ?? { courses: [] };

  async function saveFacts(): Promise<boolean> {
    try {
      await api(`/applications/${id}/facts`, json("PUT", facts));
      return true;
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not save" });
      return false;
    }
  }
  async function run(action: () => Promise<void>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
      if (ok) setMsg({ kind: "ok", text: ok });
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  }
  const save = () => run(async () => { if (!(await saveFacts())) throw new Error("Not saved"); await load(); }, "Saved.");
  const evaluate = () =>
    run(async () => {
      if (!(await saveFacts())) throw new Error("Not saved");
      await api(`/applications/${id}/evaluate`, { method: "POST" });
      setVerdicts({});
      await load();
      go(2);
    }, "");

  const latest = evals[0];
  async function answer(ruleId: string, agreed: boolean) {
    if (!latest) return;
    setVerdicts((v) => ({ ...v, [ruleId]: agreed }));
    try {
      await api(`/evaluations/${latest.id}/feedback`, json("POST", { ruleId, agreed }));
    } catch (e) {
      setMsg({ kind: "err", text: e instanceof Error ? e.message : "Could not save answer" });
    }
  }
  const decide = () =>
    run(async () => {
      if (!outcome) throw new Error("Choose a decision first.");
      await api(`/applications/${id}/decision`, json("POST", { outcome, note: note || undefined, evaluationId: latest?.id }));
      setNote("");
      await load();
    }, "Decision recorded.");

  async function saveIntake() {
    const intake = joinIntake(intakeTerm, intakeYear);
    if (intake.error) {
      setMsg({ kind: "err", text: intake.error });
      return;
    }
    await run(async () => {
      const row = await api<ApplicationRow>(`/applications/${id}/intake`, json("PUT", { intake: intake.value }));
      setApp((a) => (a ? { ...a, intake: row.intake } : a));
    }, latest ? "Intake saved. Save and evaluate again to use it." : "Intake saved.");
  }

  const setEnglish = (i: number, patch: Partial<EnglishResult>) => set({ english: facts.english.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const setBand = (i: number, k: "listening" | "reading" | "writing" | "speaking", v: string) =>
    setEnglish(i, { bands: { listening: 0, reading: 0, writing: 0, speaking: 0, ...facts.english[i].bands, [k]: num(v) ?? 0 } });
  // A level on the European scale (A1 to C2), stored as its position. 0 = not entered.
  const levelSelect = (v: number, onPick: (n: number) => void) => (
    <select value={v || 0} onChange={(e) => onPick(Number(e.target.value))}>
      <option value={0}>-</option>
      {CEFR_LEVELS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
    </select>
  );
  const setCourse = (i: number, patch: Partial<Course>) => set({ transcript: { ...tr, courses: tr.courses.map((c, j) => (j === i ? { ...c, ...patch } : c)) } });

  const sum = latest ? counts(latest.result.summary) : null;
  const outOfDate = !!latest && !!changed && (changed.facts || changed.settings);
  const why = [
    changed?.facts ? "the latest documents or facts" : "",
    changed?.settings && latest ? `the program's current settings (these results used version ${latest.programVersion}, it is now version ${programVersion})` : "",
  ].filter(Boolean).join(" and ");
  const staleNote = outOfDate && (
    <div className="msg info" style={{ display: "flex", gap: 12, alignItems: "center", justifyContent: "space-between" }}>
      <span>These results were run before {why}. Evaluate again to see current results.</span>
      <button className="btn small" disabled={busy} onClick={evaluate}>Evaluate again</button>
    </div>
  );
  const sumTotal = sum ? sum.met + sum.concern + sum.missing + sum.unclear : 0;
  const steps = [
    { name: "Documents", sub: docCount === null ? "" : `${docCount} file${docCount === 1 ? "" : "s"}`, done: (docCount ?? 0) > 0 },
    { name: "Applicant facts", sub: latest ? (outOfDate ? "Changed since evaluated" : "Evaluated") : "Check what was read", done: !!latest && !outOfDate },
    { name: "Results", sub: sum ? (sum.concern + sum.missing + sum.unclear === 0 ? `All ${sumTotal} met` : `${sum.met} of ${sumTotal} met`) : "Not run yet", done: decs.length > 0 },
    { name: "Decision", sub: decs[0] ? OUTCOME_LABELS[decs[0].outcome] : "Not decided yet", done: decs.length > 0 },
  ];

  return (
    <>
      <h1>{app.applicantName}</h1>
      <p className="sub">{programName}{app.intake ? ` · ${app.intake}` : ""}</p>
      {msg && <div className={`msg ${msg.kind}`}>{msg.text}</div>}

      <ol className="stepper" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s.name} className={`stp ${i === step ? "current" : s.done ? "done" : "todo"}`}>
            <button onClick={() => go(i)} aria-current={i === step ? "step" : undefined}>
              <span className="dot">{i !== step && s.done ? "\u2713" : i + 1}</span>
              <span className="name">{s.name}</span>
              <span className="sub">{s.sub}</span>
            </button>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <>
          <Documents applicationId={id} facts={facts} setFacts={setFacts} onChanged={load} onUpdated={refreshStatus} onCount={setDocCount} hidden={notAsked} />
        </>
      )}
      {step === 1 && (
        <>
          <div className="panel">
            <header><h2>Intake</h2></header>
            <div className="body row">
              <IntakeFields term={intakeTerm} year={intakeYear} onChange={(t, y) => { setIntakeTerm(t); setIntakeYear(y); }} />
              <div className="fit"><button className="btn small" disabled={busy || app.status === "decided"} onClick={saveIntake}>Save intake</button></div>
            </div>
            <p className="hint" style={{ padding: "0 18px 14px", margin: 0 }}>{app.intake ? "The intake sets the date a test result must still be valid on." : "No intake is saved for this application yet. Choose one and save it: the date a test result must still be valid on depends on it."}</p>
          </div>

          {statementMinWords > 0 && asked("statement") && (
            <div className="panel">
              <header><h2>Statement of interest</h2></header>
              <div className="body">
                <label>Word count</label>
                <input type="number" min={0} value={facts.statement?.wordCount ?? ""} onChange={(e) => set({ statement: { wordCount: num(e.target.value) } })} />
                <p className="hint">This program asks for at least {statementMinWords} words. Enter the count from the statement.</p>
              </div>
            </div>
          )}

          {asked("degree_certificate") && (
          <div className="panel">
            <header><h2>Degree</h2></header>
            <div className="body row">
              <div><label>Degree</label><input value={facts.degree?.title ?? ""} onChange={(e) => set({ degree: { field: "", ...facts.degree, title: e.target.value } })} placeholder="Bachelor of Science" /></div>
              <div><label>Field</label><input value={facts.degree?.field ?? ""} onChange={(e) => set({ degree: { title: "", ...facts.degree, field: e.target.value } })} placeholder="Computer Science" /></div>
              <div><label>Program years</label><input type="number" value={facts.degree?.programYears ?? ""} onChange={(e) => set({ degree: { title: "", field: "", ...facts.degree, programYears: num(e.target.value) } })} /></div>
              <div><label>Level</label>
                <select value={facts.degree?.level ?? ""} onChange={(e) => set({ degree: { title: "", field: "", ...facts.degree, level: (e.target.value || undefined) as "bachelor" | "master" | "doctorate" | undefined } })}>
                  <option value="">Not stated</option><option value="bachelor">Bachelor&apos;s</option><option value="master">Master&apos;s</option><option value="doctorate">Doctorate</option>
                </select></div>
              <div><label>Country of the institution</label><input value={facts.degree?.country ?? ""} onChange={(e) => set({ degree: { title: "", field: "", ...facts.degree, country: e.target.value || undefined } })} placeholder="Canada" /></div>
              <div><label>Date awarded</label><input type="date" value={facts.degree?.awardedOn ?? ""} onChange={(e) => set({ degree: { title: "", field: "", ...facts.degree, awardedOn: e.target.value || undefined } })} /></div>
            </div>
          </div>
          )}

          {asked("transcript") && (
          <div className="panel">
            <header><h2>Transcript</h2></header>
            <div className="body">
              <div className="row">
                <div><label>Overall average, as the transcript states it</label>
                  <input type="number" step="0.01" value={tr.average?.value ?? ""}
                    onChange={(e) => { const n = num(e.target.value); set({ transcript: { ...tr, average: n === undefined ? undefined : { value: n, scale: tr.average?.scale ?? "percent" } } }); }} /></div>
                <div><label>Reported as</label>
                  <select value={tr.average?.scale ?? "percent"} onChange={(e) => set({ transcript: { ...tr, average: tr.average ? { ...tr.average, scale: e.target.value as "percent" | "gpa4" } : undefined } })}>
                    <option value="percent">Percentage</option><option value="gpa4">GPA out of 4.0</option></select></div>
                {lastYears !== null && (
                <div><label>Average over the last {lastYears === 1 ? "year" : `${lastYears} years`} (%)</label>
                  <input type="number" step="0.01" value={tr.lastYearsAverage ?? ""} onChange={(e) => set({ transcript: { ...tr, lastYearsAverage: num(e.target.value) } })} /></div>
                )}
              </div>
              <p className="hint">Leave an average empty when the transcript does not state it: UAdmit computes it from the course grades{lastYears !== null ? ", and the final years from each course's year of study" : ""}.{lastYears !== null ? " This program also accepts a strong average over the final years, which only matters when the overall average is below the minimum." : ""}</p>
              <div className="courses-line">
                <span className="hint">
                  {tr.courses.length === 0
                    ? "No courses yet."
                    : `${tr.courses.length} courses: ${tr.courses.filter((c) => c.status === "completed").length} completed, ${tr.courses.filter((c) => c.status === "failed").length} failed, ${tr.courses.filter((c) => c.status === "withdrawn").length} withdrawn, ${tr.courses.filter((c) => c.status === "in_progress").length} in progress.`}
                </span>
                <button className="btn small" onClick={() => setCoursesOpen(true)}>{tr.courses.length === 0 ? "Add courses" : "View and edit courses"}</button>
              </div>
            </div>
          </div>
          )}

          {coursesOpen && (
            <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setCoursesOpen(false); }}>
              <div className="modal" role="dialog" aria-modal="true" aria-label="Courses">
                <header>
                  <h2>Courses ({tr.courses.length})</h2>
                  <button className="btn small" onClick={() => setCoursesOpen(false)}>Close</button>
                </header>
                <div className="modal-body">
                  <label className="inline"><input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} /> Only failed, withdrawn and in progress</label>
                  <table style={{ marginTop: 10 }}>
                    <thead><tr><th>Code</th><th>Title</th><th>Grade %</th><th>Year</th><th>Credits</th><th>Status</th><th /></tr></thead>
                    <tbody>
                      {tr.courses.map((c, i) => (!onlyFlagged || c.status !== "completed" ? (
                        <tr key={i} className={c.status === "completed" ? "" : "flag"}>
                          <td><input value={c.code} onChange={(e) => setCourse(i, { code: e.target.value })} /></td>
                          <td><input value={c.title} onChange={(e) => setCourse(i, { title: e.target.value })} /></td>
                          <td><input type="number" style={{ width: 80 }} value={c.percent ?? ""} onChange={(e) => setCourse(i, { percent: num(e.target.value) ?? null })} /></td>
                          <td><input type="number" min={1} max={8} aria-label="Year of study" style={{ width: 60 }} value={c.year ?? ""} onChange={(e) => { const n = num(e.target.value); setCourse(i, { year: n !== undefined && Number.isInteger(n) && n >= 1 && n <= 8 ? n : undefined }); }} /></td>
                          <td><input type="number" min={0} step="0.5" aria-label="Credits" style={{ width: 70 }} value={c.credits ?? ""} onChange={(e) => { const n = num(e.target.value); setCourse(i, { credits: n !== undefined && n >= 0 ? n : undefined }); }} /></td>
                          <td><select style={{ minWidth: 130 }} value={c.status} onChange={(e) => setCourse(i, { status: e.target.value as Course["status"] })}>
                            <option value="completed">completed</option><option value="failed">failed</option><option value="withdrawn">withdrawn</option><option value="in_progress">in progress</option></select></td>
                          <td><button className="btn small" onClick={() => set({ transcript: { ...tr, courses: tr.courses.filter((_, j) => j !== i) } })}>Remove</button></td>
                        </tr>
                      ) : null))}
                    </tbody>
                  </table>
                  <div className="row" style={{ marginTop: 10 }}>
                    <div className="fit"><button className="btn small" onClick={() => { setOnlyFlagged(false); set({ transcript: { ...tr, courses: [...tr.courses, { code: "", title: "", percent: null, status: "completed" }] } }); }}>Add course</button></div>
                  </div>
                  <div className="field" style={{ marginTop: 12 }}>
                    <label>Or paste courses, one per line, in the order they appear: code, title, grade (use W for withdrawn)</label>
                    <textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={"CSCI350, Data Structures, 78\nCSCI250, Introduction to Programming, W"} />
                    <button className="btn small" style={{ marginTop: 6 }} onClick={() => { setOnlyFlagged(false); set({ transcript: { ...tr, courses: [...tr.courses, ...parseCourses(paste)] } }); setPaste(""); }}>Add pasted courses</button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {testOptions.length > 0 && (
          <div className="panel">
            <header><h2>{testOptions.some((k) => TEST_INFO[k].language === "english") && testOptions.some((k) => TEST_INFO[k].language === "french") ? "English and French" : testOptions.some((k) => TEST_INFO[k].language === "french") ? "French" : "English"} test results</h2>
              <button className="btn small" onClick={() => set({ english: [...facts.english, { test: testOptions[0] ?? "ielts", overall: 0, testDate: "" }] })}>Add result</button></header>
            <div className="body">
              {facts.english.length === 0 && <p className="hint">No result entered.</p>}
              {facts.english.map((r, i) => (
                <div className="row" key={i} style={{ marginBottom: 10 }}>
                  <div><label>Test</label><select value={r.test} onChange={(e) => setEnglish(i, { test: e.target.value as TestKey })}>{[...new Set([...testOptions, r.test])].map((k) => <option key={k} value={k}>{TEST_LABELS[k]}</option>)}</select></div>
                  {TEST_INFO[r.test].cefr ? (
                    <>
                      <div><label>Overall level</label>{levelSelect(r.overall, (n) => setEnglish(i, { overall: n }))}</div>
                      {(["listening", "reading", "writing", "speaking"] as const).map((k) => (
                        <div key={k}><label>{k}</label>{levelSelect(r.bands?.[k] ?? 0, (n) => setBand(i, k, String(n)))}</div>
                      ))}
                    </>
                  ) : (
                    <>
                      <div><label>Overall</label><input type="number" step="0.5" value={r.overall || ""} onChange={(e) => setEnglish(i, { overall: num(e.target.value) ?? 0 })} /></div>
                      {(["listening", "reading", "writing", "speaking"] as const).map((k) => (
                        <div key={k}><label>{k}</label><input type="number" step="0.5" value={r.bands?.[k] ?? ""} onChange={(e) => setBand(i, k, e.target.value)} /></div>
                      ))}
                    </>
                  )}
                  <div><label>{TEST_INFO[r.test].neverExpires ? "Test date (optional)" : "Test date"}</label><input type="date" value={r.testDate} onChange={(e) => setEnglish(i, { testDate: e.target.value })} /></div>
                  <div className="fit"><button className="btn small" onClick={() => set({ english: facts.english.filter((_, j) => j !== i) })}>Remove</button></div>
                </div>
              ))}
              <p className="hint">Leave the four parts empty for a test that does not report them.</p>
            </div>
          </div>
          )}

          {!(statementMinWords > 0 && asked("statement")) && !asked("degree_certificate") && !asked("transcript") && testOptions.length === 0 && (
            <p className="hint">This program does not ask for any facts to be entered.</p>
          )}
        </>
      )}
      {step === 2 && (
        <>
          {staleNote}
          <div className="panel">
            <header><h2>What the tool found</h2>{latest && <span className="hint">{new Date(latest.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}, settings v{latest.programVersion}</span>}</header>
            <div className="body">
              {latest && (() => {
                const s = counts(latest.result.summary);
                const t = Math.max(1, s.met + s.concern + s.missing + s.unclear);
                return (
                  <div style={{ marginBottom: 14 }}>
                    <div className="tally" role="img" aria-label={summaryText(s)}>
                      <i className="m" style={{ width: `${(s.met / t) * 100}%` }} /><i className="c" style={{ width: `${((s.concern + s.unclear) / t) * 100}%` }} /><i className="x" style={{ width: `${(s.missing / t) * 100}%` }} />
                    </div>
                    <div className="tally-text">{summaryText(s)}</div>
                  </div>
                );
              })()}
              {!latest ? <p className="hint">Not evaluated yet. Fill in the facts and choose Save and evaluate.</p> : (() => {
                const docRows = latest.result.results.filter((r) => r.id.startsWith("doc_"));
                const sources = latest.configSnapshot?.sources ?? {};
                const checks = latest.result.results.filter((r) => !r.id.startsWith("doc_"));
                return (
                  <>
                    <div className="group-title">Documents <span className="legend">Green: received. Grey: not received.</span></div>
                    <div className="docline">
                      {docRows.map((r) => (
                        <span key={r.id} className={`pill ${r.status}`} title={r.status === "met" ? "Received" : "Not received"}>
                          {r.label}{!r.required && " (optional)"}
                          <span className="sr-only">{r.status === "met" ? ", received" : ", not received"}</span>
                        </span>
                      ))}
                    </div>
                    <Sources list={sources.documents} />
                    <div className="group-title">Checks</div>
                    <div className="checks">
                      {checks.map((r) => (
                        <div className={`check ${r.status}`} key={r.id}>
                          <div className="check-head"><h3>{r.label}</h3><span className={`pill ${r.status}`}>{STATUS_TEXT[r.status]}</span></div>
                          <div className="check-val">{r.value}</div>
                          <div className="check-rule">Asked: {r.rule}</div>
                          {r.notes.length > 0 && <ul className="check-notes">{r.notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
                          <Sources list={sources[r.id]} />
                          <div className="verdict">Is this right?
                            <button className={`btn small yes ${verdicts[r.id] === true ? "on" : ""}`} onClick={() => answer(r.id, true)}>Yes</button>
                            <button className={`btn small no ${verdicts[r.id] === false ? "on" : ""}`} onClick={() => answer(r.id, false)}>No</button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {evals.length > 1 && (
            <div className="panel">
              <header><h2>Earlier evaluations</h2></header>
              <div className="body">
                <ul className="hist">
                  {evals.slice(1).map((e) => {
                    const sm = counts(e.result.summary);
                    const total = sm.met + sm.concern + sm.missing + sm.unclear;
                    const toCheck = sm.concern + sm.missing + sm.unclear;
                    return (
                      <li key={e.id}>
                        <div className="hist-top"><time>{new Date(e.createdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time><span className="hint">settings v{e.programVersion}</span></div>
                        <div className="eval-line">
                          <span className={`pill ${toCheck === 0 ? "met" : "concern"}`}>{toCheck === 0 ? `All ${total} met` : `${sm.met} of ${total} met, ${toCheck} to check`}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          )}
        </>
      )}
      {step === 3 && (
        <>
          {staleNote}
          <div className="panel">
            <header><h2>Reviewer decision</h2></header>
            <div className="body">
              <p className="hint" style={{ marginTop: 0 }}>UAdmit does not admit or reject anyone. The Registrar makes the final decision in the university&apos;s admission portal. Choose your outcome and add a reason if you like.</p>
              <div className="seg">
                {OUTCOMES.map((o) => <button key={o} className={outcome === o ? "on" : ""} onClick={() => setOutcome(o)}>{OUTCOME_LABELS[o]}</button>)}
              </div>
              <textarea rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" />
              <div style={{ marginTop: 10 }}><button className="btn primary" disabled={busy} onClick={decide}>Record decision</button></div>
              {decs.length > 0 && (
                <>
                  <div className="group-title" style={{ marginTop: 20 }}>Decisions on this application</div>
                  <ol className="timeline">
                    {decs.map((d, i) => (
                      <li key={d.id} className={`${d.outcome} ${i === 0 ? "latest" : ""}`}>
                        <div className="tl-top">
                          <span className={`out ${d.outcome}`}>{OUTCOME_LABELS[d.outcome]}</span>
                          {i === 0 && <span className="tl-now">Latest</span>}
                          <time>{new Date(d.decidedAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}</time>
                        </div>
                        {d.note && <p>{d.note}</p>}
                      </li>
                    ))}
                  </ol>
                </>
              )}
            </div>
          </div>

        </>
      )}

      <div className="stepnav">
        <div>{step > 0 && <button className="btn" onClick={() => go(step - 1)}>Back</button>}</div>
        <div className="stepnav-right">
          {step === 0 && <button className="btn primary" onClick={() => go(1)}>Next: Applicant facts</button>}
          {step === 1 && (
            <>
              <button className="btn" disabled={busy} onClick={save}>Save facts</button>
              <button className="btn primary" disabled={busy} onClick={evaluate}>Save and evaluate</button>
            </>
          )}
          {step === 2 && <button className="btn primary" onClick={() => go(3)}>Next: Decision</button>}
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return <Page_ />;
}
