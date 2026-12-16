"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { useApi } from "@/lib/api";
import { OUTCOME_LABELS, type Analytics, type Outcome } from "@/lib/types";

const monthLabel = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString("en-CA", { month: "short", year: "2-digit" });
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);
// Each outcome keeps its own colour (fixed order, no meaning of good or bad).
const OUTCOME_COLOR: Record<Outcome, string> = { admit: "var(--ov-d1)", admit_conditionally: "var(--ov-d2)", request_documents: "var(--ov-d3)", do_not_admit: "var(--ov-d4)" };

function Card({ label, value, note, color, share, href }: { label: string; value: number; note: string; color: string; share?: number; href?: string }) {
  const body = (
    <>
      <div className="l">{label}</div>
      <div className="n">{value}</div>
      <div className="s">{note}</div>
      {share !== undefined && <div className="ov-meter"><i style={{ width: `${share}%`, background: color }} /></div>}
    </>
  );
  const style = { "--c": color } as React.CSSProperties;
  return href ? <Link className="panel ov-kpi" style={style} href={href} title="Open this list">{body}</Link> : <div className="panel ov-kpi" style={style}>{body}</div>;
}

function Panel({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div className="panel">
      <header><h2>{title}</h2>{aside}</header>
      <div className="body">{children}</div>
    </div>
  );
}

// Horizontal bars, one row per item. A row may have two parts (such as needs review and not found).
function BarRows({ rows }: { rows: { name: string; parts: { value: number; color: string; label: string }[] }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.parts.reduce((a, p) => a + p.value, 0)));
  return (
    <div className="ov-rows">
      {rows.map((r, i) => {
        const total = r.parts.reduce((a, p) => a + p.value, 0);
        return (
          <div className="ov-row" key={`${r.name}-${i}`}>
            <span className="nm" title={r.name}>{r.name}</span>
            <div className="ov-track" title={`${r.name}: ${r.parts.map((p) => `${p.value} ${p.label}`).join(", ")}`}>
              {r.parts.filter((p) => p.value > 0).map((p) => <i key={p.label} style={{ width: `${(p.value / max) * 100}%`, background: p.color }} />)}
            </div>
            <span className="v">{total}</span>
          </div>
        );
      })}
    </div>
  );
}

function Donut({ parts, total, caption }: { parts: { name: string; value: number; color: string }[]; total: number; caption: string }) {
  const R = 70;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="ov-donutwrap">
      <div className="ov-donut">
        <svg viewBox="0 0 190 190" role="img" aria-label={parts.map((p) => `${p.name} ${p.value}`).join(", ")}>
          {parts.filter((p) => p.value > 0).map((p) => {
            const len = (p.value / total) * C;
            const el = <circle key={p.name} cx="95" cy="95" r={R} stroke={p.color} strokeDasharray={`${Math.max(len - 3, 0)} ${C}`} strokeDashoffset={-offset}><title>{`${p.name}: ${p.value} (${pct(p.value, total)}%)`}</title></circle>;
            offset += len;
            return el;
          })}
        </svg>
        <div className="c"><b>{total}</b><span>{caption}</span></div>
      </div>
      <div className="ov-legend-list">
        {parts.map((p) => (
          <div key={p.name}><i style={{ background: p.color }} /><span>{p.name}</span><b>{p.value}</b><em>{pct(p.value, total)}%</em></div>
        ))}
      </div>
    </div>
  );
}

function View() {
  const api = useApi();
  const [a, setA] = useState<Analytics | null>(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState<"donut" | "bars">("donut");
  useEffect(() => {
    api<Analytics>("/analytics").then(setA).catch((e) => setError(e.message));
  }, [api]);
  if (error) return <div className="msg err">{error}</div>;
  if (!a) return <div className="empty">Loading...</div>;

  const total = a.applications.total;
  const draft = a.applications.byStatus.draft ?? 0;
  const inReview = a.applications.byStatus.in_review ?? 0;
  const decided = a.decisions.total;
  const admitted = (a.decisions.byOutcome.admit ?? 0) + (a.decisions.byOutcome.admit_conditionally ?? 0);
  const rate = a.reviewerAgreement.rate;
  const outcomes = (Object.keys(OUTCOME_LABELS) as Outcome[]).map((o) => ({ key: o, name: OUTCOME_LABELS[o], value: a.decisions.byOutcome[o] ?? 0, color: OUTCOME_COLOR[o] }));
  const stages = [
    { name: "Draft", value: draft, color: "var(--ov-p1)", ink: "#0f2a52" },
    { name: "In review", value: inReview, color: "var(--ov-p2)", ink: "#fff" },
    { name: "Decided", value: decided, color: "var(--ov-p3)", ink: "#fff" },
  ];
  // The same requirement can appear under more than one id (older saved evaluations), so rows with one label are added together.
  const flagged = new Map<string, { review: number; missing: number }>();
  for (const f of a.mostFlagged) {
    const cur = flagged.get(f.label) ?? { review: 0, missing: 0 };
    flagged.set(f.label, { review: cur.review + f.concern + (f.unclear ?? 0), missing: cur.missing + f.missing });
  }
  const flaggedRows = [...flagged.entries()].sort((x, y) => y[1].review + y[1].missing - (x[1].review + x[1].missing)).slice(0, 8);
  // Many programs: the biggest eight, and the rest added together.
  const programsAll = a.byProgram ?? [];
  const byProgram = programsAll.length > 8
    ? [...programsAll.slice(0, 8), { name: `Other (${programsAll.length - 8} programs)`, count: programsAll.slice(8).reduce((n, p) => n + p.count, 0) }]
    : programsAll;
  const byMonth = a.byMonth ?? [];
  const monthMax = Math.max(1, ...byMonth.map((m) => Math.max(m.created, m.decided)));
  const byIntake = a.byIntake ?? [];
  const intakeMax = Math.max(1, ...byIntake.map((i) => i.count));

  return (
    <>
      <h1>Overview</h1>
      <p className="sub">Where applications stand, and how reviewers' decisions compare with the tool's feedback.</p>

      <div className="ov ov-g4">
        <Card label="Applications" value={total} note="all programs" color="var(--navy)" />
        <Card label="Draft" value={draft} note={`${pct(draft, total)}% of applications`} color="var(--ov-p1)" share={pct(draft, total)} />
        <Card label="In review" value={inReview} note={`${pct(inReview, total)}% of applications`} color="var(--ov-p2)" share={pct(inReview, total)} />
        <Card label="Decided" value={decided} note={`${pct(decided, total)}% of applications`} color="var(--ov-p3)" share={pct(decided, total)} />
      </div>

      <div className="ov ov-g21">
        <Panel title="Where applications stand" aside={<span className="hint">{total} applications</span>}>
          {total === 0 ? <p className="hint">No applications yet.</p> : (
            <>
              <div className="ov-seg" role="img" aria-label={stages.map((s) => `${s.name} ${s.value}`).join(", ")}>
                {stages.filter((s) => s.value > 0).map((s) => <div key={s.name} title={`${s.name}: ${s.value} (${pct(s.value, total)}%)`} style={{ flex: s.value, background: s.color, color: s.ink }}>{s.value}</div>)}
              </div>
              <div className="ov-legend">{stages.map((s) => <span key={s.name}><i style={{ background: s.color }} /><b>{s.name}</b> {s.value}</span>)}</div>
              <p className="hint" style={{ margin: "14px 0 0" }}>A draft is waiting for documents, an application in review is ready for a reviewer, and a decided one has a recorded outcome.</p>
            </>
          )}
        </Panel>
        <Panel title="Reviewer agreement with the tool">
          {rate === null ? <p className="hint">No Yes/No answers recorded yet.</p> : (
            <>
              <div className="ov-big">{Math.round(rate * 100)}%</div>
              <div className="hint" style={{ margin: "4px 0 12px" }}>{a.reviewerAgreement.agreed} of {a.reviewerAgreement.answers} answers agreed</div>
              <div className="ov-meter big" title={`${a.reviewerAgreement.agreed} agreed, ${a.reviewerAgreement.answers - a.reviewerAgreement.agreed} did not`}><i style={{ width: `${rate * 100}%`, background: "var(--ov-count)" }} /></div>
              <p className="hint" style={{ margin: "12px 0 0" }}>Based on the reviewer&apos;s Yes/No on each result. A small number of answers does not support a general claim.</p>
            </>
          )}
        </Panel>
      </div>

      <div className="ov ov-g2">
        <Panel
          title="Decisions"
          aside={
            decided > 0 ? (
              <span className="ov-tog" role="group" aria-label="Chart type">
                <button className={mode === "donut" ? "on" : ""} aria-pressed={mode === "donut"} onClick={() => setMode("donut")}>Donut</button>
                <button className={mode === "bars" ? "on" : ""} aria-pressed={mode === "bars"} onClick={() => setMode("bars")}>Bars</button>
              </span>
            ) : undefined
          }
        >
          {decided === 0 ? <p className="hint">No decisions yet.</p> : mode === "donut" ? (
            <Donut parts={outcomes} total={decided} caption="decisions" />
          ) : (
            <BarRows rows={outcomes.map((o) => ({ name: o.name, parts: [{ value: o.value, color: o.color, label: "decisions" }] }))} />
          )}
          {decided > 0 && <p className="hint" style={{ margin: "14px 0 0" }}>{admitted} of {decided} decisions were Admit or Admit with conditions ({pct(admitted, decided)}%).</p>}
        </Panel>
        <Panel title="Applications by program">
          {byProgram.length === 0 ? <p className="hint">No applications yet.</p> : <BarRows rows={byProgram.map((p) => ({ name: p.name, parts: [{ value: p.count, color: "var(--ov-count)", label: "applications" }] }))} />}
        </Panel>
      </div>

      <div className="ov ov-g1">
        <Panel title="Applications over time" aside={<span className="hint">by month</span>}>
          {byMonth.length === 0 ? <p className="hint">No applications yet.</p> : (
            <>
              <div className="ov-months">
                {byMonth.map((m) => (
                  <div className="mo" key={m.month} title={`${monthLabel(m.month)}: ${m.created} received, ${m.decided} decided`}>
                    <div className="pair">
                      <div className="bar a">{m.created > 0 && <span>{m.created}</span>}<i style={{ height: `${(m.created / monthMax) * 100}%` }} /></div>
                      <div className="bar b">{m.decided > 0 && <span>{m.decided}</span>}<i style={{ height: `${(m.decided / monthMax) * 100}%` }} /></div>
                    </div>
                    <span>{monthLabel(m.month)}</span>
                  </div>
                ))}
              </div>
              <div className="ov-legend"><span><i style={{ background: "var(--ov-count)" }} />Applications received</span><span><i style={{ background: "var(--ov-p3)" }} />Decisions recorded</span></div>
            </>
          )}
        </Panel>
      </div>

      <div className="ov ov-g21">
        <Panel title="Most often flagged requirements" aside={<span className="hint">latest evaluation of each application</span>}>
          {flaggedRows.length === 0 ? <p className="hint">Nothing flagged yet.</p> : (
            <>
              <BarRows rows={flaggedRows.map(([name, v]) => ({ name, parts: [{ value: v.review, color: "var(--ov-needs)", label: "need review" }, { value: v.missing, color: "var(--ov-missing)", label: "not found" }] }))} />
              <div className="ov-legend"><span><i style={{ background: "var(--ov-needs)" }} />Needs review</span><span><i style={{ background: "var(--ov-missing)" }} />Not found</span></div>
            </>
          )}
        </Panel>
        <Panel title="Applications by intake">
          {byIntake.length === 0 ? <p className="hint">No applications yet.</p> : (
            <div className="ov-cols">
              {byIntake.map((i) => (
                <div className="col" key={i.intake}>
                  <b>{i.count}</b>
                  <div className="b" style={{ height: `${(i.count / intakeMax) * 100}px` }} title={`${i.intake}: ${i.count}`} />
                  <span className="it"><em>{i.intake.split(" ")[0]}</em>{i.intake.split(" ")[1]}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}

export default function Page() {
  return <View />;
}
