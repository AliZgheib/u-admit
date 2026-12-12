"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useOrganization } from "@clerk/nextjs";
import { useApi } from "@/lib/api";
import { OUTCOME_LABELS, type Analytics, type Outcome } from "@/lib/types";

function View() {
  const api = useApi();
  const [a, setA] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const { organization } = useOrganization();
  useEffect(() => {
    api<Analytics>("/analytics").then(setA).catch((e) => setError(e.message));
  }, [api]);
  if (error) return <div className="msg err">{error}</div>;
  if (!a) return <div className="empty">Loading...</div>;

  const total = a.decisions.total || 1;
  const rate = a.reviewerAgreement.rate;
  return (
    <>
      <h1>Overview</h1>
      <p className="sub">Across all applications at {organization?.name ?? "this university"}.</p>

      <div className="stats">
        <div className="stat"><div className="n">{a.applications.total}</div><div className="l">applications</div></div>
        <div className="stat"><div className="n">{a.applications.byStatus.draft ?? 0}</div><div className="l">draft</div></div>
        <Link className="stat" href="/applications?status=in_review" title="Open the applications in review"><div className="n">{a.applications.byStatus.in_review ?? 0}</div><div className="l">in review</div></Link>
        <div className="stat"><div className="n">{a.decisions.total}</div><div className="l">decided</div></div>
        <div className="stat"><div className="n">{(a.decisions.byOutcome.admit ?? 0) + (a.decisions.byOutcome.admit_conditionally ?? 0)}</div><div className="l">admitted (incl. conditions)</div></div>
        <div className="stat"><div className="n">{a.decisions.byOutcome.do_not_admit ?? 0}</div><div className="l">not admitted</div></div>
      </div>

      <div className="grid2">
        <div className="panel">
          <header><h2>Decisions</h2></header>
          <div className="body">
            {a.decisions.total === 0 ? <p className="hint">No decisions yet.</p> : (Object.keys(OUTCOME_LABELS) as Outcome[]).map((o) => (
              <div className="field" key={o}>
                <label>{OUTCOME_LABELS[o]}: {a.decisions.byOutcome[o] ?? 0}</label>
                <div className="bar"><i style={{ width: `${((a.decisions.byOutcome[o] ?? 0) / total) * 100}%` }} /></div>
              </div>
            ))}
          </div>
        </div>

        <div className="panel">
          <header><h2>Reviewer agreement with the tool</h2></header>
          <div className="body">
            {rate === null ? <p className="hint">No Yes/No answers recorded yet.</p> : (
              <>
                <div className="stat" style={{ boxShadow: "none" }}><div className="n">{Math.round(rate * 100)}%</div><div className="l">{a.reviewerAgreement.agreed} of {a.reviewerAgreement.answers} answers agreed</div></div>
                <p className="hint">Based on the reviewer&apos;s Yes/No on each result. A small number of answers does not support a general claim.</p>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <header><h2>Most often flagged requirements</h2><span className="hint">latest evaluation of each application</span></header>
        {a.mostFlagged.length === 0 ? <div className="empty">Nothing flagged yet.</div> : (
          <table>
            <thead><tr><th>Requirement</th><th>Needs review</th><th>Not found</th></tr></thead>
            <tbody>{a.mostFlagged.map((f) => <tr key={f.id}><td>{f.label}</td><td>{f.concern + (f.unclear ?? 0)}</td><td>{f.missing}</td></tr>)}</tbody>
          </table>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return <View />;
}
