"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useConfirm } from "@/components/Confirm";
import { useMe } from "@/components/Shell";
import { json, useApi } from "@/lib/api";
import { counts, needsReview, summaryText, type ApplicationListItem, type ApplicationRow, type ProgramRow, type Summary } from "@/lib/types";

const pct = (n: number, s: Summary) => (n / Math.max(1, Object.values(counts(s)).reduce((a, b) => a + b, 0))) * 100;
const STATUS_LABEL = { draft: "Draft", in_review: "In review", decided: "Decided" } as const;

// The current term and the eight after it. Winter starts in January, Summer in May, Fall in September.
function upcomingIntakes(now = new Date()): string[] {
  const terms = ["Winter", "Summer", "Fall"];
  let i = now.getMonth() < 4 ? 0 : now.getMonth() < 8 ? 1 : 2;
  let year = now.getFullYear();
  const out: string[] = [];
  while (out.length < 9) {
    out.push(`${terms[i]} ${year}`);
    i = (i + 1) % 3;
    if (i === 0) year++;
  }
  return out;
}

function Dashboard() {
  const api = useApi();
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const isAdmin = useMe()?.role === "admin";
  const [apps, setApps] = useState<ApplicationListItem[] | null>(null);
  const [filter, setFilter] = useState<"all" | keyof typeof STATUS_LABEL>("all");
  const [programs, setPrograms] = useState<ProgramRow[]>([]);
  const [programId, setProgramId] = useState("");
  const [name, setName] = useState("");
  const [intake, setIntake] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [a, p] = await Promise.all([api<ApplicationListItem[]>("/applications"), api<ProgramRow[]>("/programs")]);
      setApps(a);
      setPrograms(p);
      setProgramId((cur) => cur || p[0]?.id || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [api]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    const s = new URLSearchParams(window.location.search).get("status");
    if (s === "draft" || s === "in_review" || s === "decided") setFilter(s);
  }, []);

  async function remove(a: ApplicationListItem) {
    const ok = await confirm({
      title: `Delete the application for ${a.applicantName}?`,
      body: (
        <>
          <p>Its documents, evaluations and answers are deleted too. This cannot be undone.</p>
          {a.status === "decided" && <p className="confirm-warn">It has a recorded decision. The decision is erased too.</p>}
        </>
      ),
      action: "Delete application",
      danger: true,
    });
    if (!ok) return;
    try {
      await api<unknown>(`/applications/${a.id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete");
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    try {
      const row = await api<ApplicationRow>("/applications", json("POST", { applicantName: name.trim(), intake: intake.trim() || undefined, programId }));
      router.push(`/applications/${row.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create");
    }
  }

  const countOf = (s: keyof typeof STATUS_LABEL) => (apps ?? []).filter((a) => a.status === s).length;
  const shown = (apps ?? []).filter((a) => filter === "all" || a.status === filter);
  return (
    <>
      {confirmDialog}
      <h1>Applications</h1>
      <p className="sub">Add the applicant&apos;s documents, review what the tool found, and record your decision. The tool never decides.</p>
      {error && <div className="msg err">{error}</div>}

      <div className="panel">
        <header><h2>New application</h2></header>
        {programs.length === 0 && <p className="hint" style={{ padding: "14px 18px 0", margin: 0 }}>This university has no program yet. {isAdmin ? "Add one under Programs, then come back to create an application." : "Ask an admin to add one."}</p>}
        <form className="body row" onSubmit={create}>
          <div><label>Program</label>
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} required>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <div><label>Applicant name</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required /></div>
          <div><label>Intake</label>
            <select value={intake} onChange={(e) => setIntake(e.target.value)}>
              <option value="">Not set</option>
              {upcomingIntakes().map((t) => <option key={t} value={t}>{t}</option>)}
            </select></div>
          <div className="fit"><button className="btn primary" type="submit" disabled={programs.length === 0}>Create</button></div>
        </form>
      </div>

      <div className="panel">
        <header>
          <h2>Applications</h2>
          <div className="filters" role="group" aria-label="Filter by status">
            {([["all", "All", apps?.length ?? 0], ["draft", "Draft", countOf("draft")], ["in_review", "In review", countOf("in_review")], ["decided", "Decided", countOf("decided")]] as const).map(([key, label, n]) => (
              <button key={key} className={filter === key ? "on" : ""} aria-pressed={filter === key} onClick={() => setFilter(key)}>{label} <span>{n}</span></button>
            ))}
          </div>
        </header>
        {apps === null ? (
          <div className="empty">Loading...</div>
        ) : apps.length === 0 ? (
          <div className="empty">No applications yet. Create the first one above.</div>
        ) : shown.length === 0 ? (
          <div className="empty">No applications with this status.</div>
        ) : (
          <table>
            <thead><tr><th>Applicant</th><th>Program</th><th>Intake</th><th>Status</th><th>Last evaluation</th><th>Updated</th><th></th></tr></thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.applicantName}</b></td>
                  <td>{a.programName}</td>
                  <td>{a.intake ?? ""}</td>
                  <td><span className={`pill ${a.status}`}>{STATUS_LABEL[a.status]}</span></td>
                  <td>
                    {a.summary ? (
                      <>
                        <div className="tally" role="img" aria-label={summaryText(a.summary)}>
                          <i className="m" style={{ width: `${pct(a.summary.met ?? 0, a.summary)}%` }} />
                          <i className="c" style={{ width: `${pct(needsReview(a.summary), a.summary)}%` }} />
                          <i className="x" style={{ width: `${pct(a.summary.missing ?? 0, a.summary)}%` }} />
                        </div>
                        <div className="tally-text">{summaryText(a.summary)}</div>
                      </>
                    ) : (
                      <span className="hint">not evaluated</span>
                    )}
                  </td>
                  <td>{new Date(a.updatedAt).toLocaleDateString()}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <Link className="btn" href={`/applications/${a.id}`}>Open</Link>
                    {isAdmin && <button className="btn danger" style={{ marginLeft: 8 }} onClick={() => remove(a)}>Delete</button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Dashboard />
  );
}
