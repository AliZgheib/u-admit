"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Shell, { useMe } from "@/components/Shell";
import { json, useApi } from "@/lib/api";
import type { Analytics, ApplicationListItem, ApplicationRow, ProgramRow } from "@/lib/types";

const pct = (n: number, s: { met: number; concern: number; missing: number }) => (n / Math.max(1, s.met + s.concern + s.missing)) * 100;
const STATUS_LABEL = { draft: "Draft", in_review: "In review", decided: "Decided" } as const;

function Dashboard() {
  const api = useApi();
  const router = useRouter();
  const isAdmin = useMe()?.role === "admin";
  const [apps, setApps] = useState<ApplicationListItem[] | null>(null);
  const [stats, setStats] = useState<Analytics | null>(null);
  const [programs, setPrograms] = useState<ProgramRow[]>([]);
  const [programId, setProgramId] = useState("");
  const [name, setName] = useState("");
  const [intake, setIntake] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      const [a, s, p] = await Promise.all([api<ApplicationListItem[]>("/applications"), api<Analytics>("/analytics"), api<ProgramRow[]>("/programs")]);
      setApps(a);
      setStats(s);
      setPrograms(p);
      setProgramId((cur) => cur || p[0]?.id || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    }
  }, [api]);
  useEffect(() => {
    load();
  }, [load]);

  async function remove(a: ApplicationListItem) {
    if (!window.confirm(`Delete the application for ${a.applicantName}? Its documents and evaluations are deleted too. This cannot be undone.`)) return;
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

  const by = stats?.applications.byStatus ?? {};
  const out = stats?.decisions.byOutcome ?? {};
  return (
    <>
      <h1>Applications</h1>
      <p className="sub">Add the applicant&apos;s documents, review what the tool found, and record your decision. The tool never decides.</p>
      {error && <div className="msg err">{error}</div>}

      <div className="stats">
        <div className="stat"><div className="n">{stats?.applications.total ?? "-"}</div><div className="l">applications</div></div>
        <div className="stat"><div className="n">{by.in_review ?? 0}</div><div className="l">in review</div></div>
        <div className="stat"><div className="n">{(out.admit ?? 0) + (out.admit_conditionally ?? 0)}</div><div className="l">admitted (incl. conditions)</div></div>
        <div className="stat"><div className="n">{out.do_not_admit ?? 0}</div><div className="l">not admitted</div></div>
      </div>

      <div className="panel">
        <header><h2>New application</h2></header>
        {programs.length === 0 && <p className="hint" style={{ padding: "14px 18px 0", margin: 0 }}>This university has no program yet. {isAdmin ? "Add one in Settings, then come back to create an application." : "Ask an admin to add one."}</p>}
        <form className="body row" onSubmit={create}>
          <div><label>Program</label>
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} required>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <div><label>Applicant name</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required /></div>
          <div><label>Intake (optional)</label><input value={intake} onChange={(e) => setIntake(e.target.value)} placeholder="Fall 2027" /></div>
          <div className="fit"><button className="btn primary" type="submit" disabled={programs.length === 0}>Create</button></div>
        </form>
      </div>

      <div className="panel">
        <header><h2>All applications</h2></header>
        {apps === null ? (
          <div className="empty">Loading...</div>
        ) : apps.length === 0 ? (
          <div className="empty">No applications yet. Create the first one above.</div>
        ) : (
          <table>
            <thead><tr><th>Applicant</th><th>Program</th><th>Intake</th><th>Status</th><th>Last evaluation</th><th>Updated</th><th></th></tr></thead>
            <tbody>
              {apps.map((a) => (
                <tr key={a.id}>
                  <td><b>{a.applicantName}</b></td>
                  <td>{a.programName}</td>
                  <td>{a.intake ?? ""}</td>
                  <td><span className={`pill ${a.status}`}>{STATUS_LABEL[a.status]}</span></td>
                  <td>
                    {a.summary ? (
                      <>
                        <div className="tally" role="img" aria-label={`${a.summary.met} met, ${a.summary.concern} may not be met, ${a.summary.missing} not found`}>
                          <i className="m" style={{ width: `${pct(a.summary.met, a.summary)}%` }} />
                          <i className="c" style={{ width: `${pct(a.summary.concern, a.summary)}%` }} />
                          <i className="x" style={{ width: `${pct(a.summary.missing, a.summary)}%` }} />
                        </div>
                        <div className="tally-text">{a.summary.met} met, {a.summary.concern} may not be met, {a.summary.missing} not found</div>
                      </>
                    ) : (
                      <span className="hint">not evaluated</span>
                    )}
                  </td>
                  <td>{new Date(a.updatedAt).toLocaleDateString()}</td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <Link className="btn" href={`/applications/${a.id}`}>Open</Link>
                    {isAdmin && a.status !== "decided" && <button className="btn danger" style={{ marginLeft: 8 }} onClick={() => remove(a)}>Delete</button>}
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
    <Shell>
      <Dashboard />
    </Shell>
  );
}
