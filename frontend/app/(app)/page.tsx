"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Sk } from "@/components/Skeleton";
import { useApi } from "@/lib/api";
import { OUTCOME_LABELS, type Analytics, type Outcome } from "@/lib/types";

const monthLabel = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString("en-CA", { month: "short", year: "2-digit" });
const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);
// Each outcome keeps its own colour (fixed order, no meaning of good or bad).
const OUTCOME_COLOR: Record<Outcome, string> = { admit: "var(--ov-d1)", admit_conditionally: "var(--ov-d2)", request_documents: "var(--ov-d3)", do_not_admit: "var(--ov-d4)" };

// Placeholders for data that is still loading. They are built from the real markup with a grey block in place of
// the text, so the page has the same size before and after the data arrives. The shimmer stops for reduced motion.
function Card({ label, value, note, color, href, loading }: { label: string; value: number; note: ReactNode; color: string; href?: string; loading?: boolean }) {
  const body = (
    <>
      <div className="l">{label}</div>
      <div className="n">{loading ? <Sk w={64} /> : value}</div>
      <div className="s">{loading ? <Sk w={112} /> : note}</div>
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

// The same rows as BarRows, with grey names and bars of different lengths.
function SkBarRows({ widths }: { widths: number[] }) {
  return (
    <div className="ov-rows" aria-hidden="true">
      {widths.map((w, i) => (
        <div className="ov-row" key={i}>
          <span className="nm"><Sk w={`${60 + ((i * 37) % 35)}%`} /></span>
          <div className="ov-track"><i className="sk" style={{ width: `${w}%`, borderRadius: "0 4px 4px 0" }} /></div>
          <span className="v"><Sk w={20} /></span>
        </div>
      ))}
    </div>
  );
}

function SkDonut() {
  return (
    <div className="ov-donutwrap" aria-hidden="true">
      <div className="ov-donut"><span className="sk-ring" /><div className="c"><b><Sk w={48} /></b><span><Sk w={60} /></span></div></div>
      <div className="ov-legend-list">
        {["Admit", "Admit with conditions", "Request more documents", "Do not admit"].map((n) => (
          <div key={n}><i className="sk" /><span>{n}</span><b><Sk w={22} /></b><em><Sk w={30} /></em></div>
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
  // The first screen ends exactly at the bottom of the window: it is as tall as the space from where it starts to the window's edge, less 24px of breathing room.
  const firstRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const fit = () => {
      const el = firstRef.current;
      if (!el) return;
      el.style.minHeight = "0px";
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.minHeight = `${Math.max(0, window.innerHeight - top - 16)}px`; // 16px: the gap under the section, which counts as part of the screen
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [a]);
  useEffect(() => {
    api<Analytics>("/analytics").then(setA).catch((e) => setError(e.message));
  }, [api]);
  if (error) return <div className="msg err">{error}</div>;
  // While the data loads, the page shows its headings and panel titles at once and grey placeholders for the data.
  const loading = a === null;
  const total = a?.applications.total ?? 0;
  const draft = a?.applications.byStatus.draft ?? 0;
  const inReview = a?.applications.byStatus.in_review ?? 0;
  const decided = a?.decisions.total ?? 0;
  const admitted = (a?.decisions.byOutcome.admit ?? 0) + (a?.decisions.byOutcome.admit_conditionally ?? 0);
  const rate = a?.reviewerAgreement.rate ?? null;
  const outcomes = (Object.keys(OUTCOME_LABELS) as Outcome[]).map((o) => ({ key: o, name: OUTCOME_LABELS[o], value: a?.decisions.byOutcome[o] ?? 0, color: OUTCOME_COLOR[o] }));
  // The server already counts each topic once per application (a document check and a value check on one subject are one topic).
  const flaggedRows = (a?.mostFlagged ?? [])
    .map((f) => ({ name: f.label, review: f.concern + (f.unclear ?? 0), missing: f.missing }))
    .sort((x, y) => y.review + y.missing - (x.review + x.missing))
    .slice(0, 8);
  // The ten programs with the most applications (the server sorts them, highest first). The list grows with the university, so it is never shown in full.
  const programsAll = a?.byProgram ?? [];
  const TOP_PROGRAMS = 10;
  const byProgram = programsAll.slice(0, TOP_PROGRAMS);
  const byMonth = a?.byMonth ?? [];
  const monthMax = Math.max(1, ...byMonth.map((m) => Math.max(m.created, m.decided)));
  const byIntake = a?.byIntake ?? [];
  const intakeMax = Math.max(1, ...byIntake.map((i) => i.count));

  return (
    <div aria-busy={loading}>
      {loading && <div role="status" className="sr-only">Loading the overview</div>}
      <div className="ov-first" ref={firstRef}>
        <h1>Overview</h1>
        <p className="sub">Where applications stand, and how reviewers' decisions compare with the tool's feedback.</p>

        <div className="ov ov-g4">
          <Card loading={loading} label="Applications" value={total} note="all programs" color="var(--navy)" />
          <Card loading={loading} label="Draft" value={draft} note={<><b>{pct(draft, total)}%</b> · {draft} of {total}</>} color="var(--ov-p1)" />
          <Card loading={loading} label="In review" value={inReview} note={<><b>{pct(inReview, total)}%</b> · {inReview} of {total}</>} color="var(--ov-p2)" />
          <Card loading={loading} label="Decided" value={decided} note={<><b>{pct(decided, total)}%</b> · {decided} of {total}</>} color="var(--ov-p3)" />
        </div>

        <div className="ov ov-g1 ov-fill">
          <Panel title="Applications by intake">
            {loading ? (
              <>
                <div className="ov-cols" aria-hidden="true">
                  {[0.35, 0.7, 0.55, 0.9, 0.45, 0.3, 0.2, 0.15].map((r, k) => (
                    <div className="col" key={k}>
                      <b><Sk w={18} /></b>
                      <div className="stack" style={{ height: `calc((100% - 66px) * ${r})` }}><i className="sk" style={{ flex: 1 }} /></div>
                      <span className="it"><em><Sk w={34} /></em><Sk w={28} /></span>
                    </div>
                  ))}
                </div>
                <div className="ov-legend"><span><i style={{ background: "var(--ov-p1)" }} />Draft</span><span><i style={{ background: "var(--ov-p2)" }} />In review</span><span><i style={{ background: "var(--ov-p3)" }} />Decided</span></div>
              </>
            ) : byIntake.length === 0 ? <p className="hint">No applications yet.</p> : (
              <>
                <div className="ov-cols">
                  {byIntake.map((i) => {
                    const parts = [
                      { name: "Decided", value: i.decided ?? 0, color: "var(--ov-p3)" },
                      { name: "In review", value: i.inReview ?? 0, color: "var(--ov-p2)" },
                      { name: "Draft", value: i.draft ?? 0, color: "var(--ov-p1)" },
                    ];
                    return (
                      <div className="col" key={i.intake}>
                        <b>{i.count}</b>
                        <div className="stack" style={{ height: `calc((100% - 66px) * ${i.count / intakeMax})` }}>
                          {parts.filter((p) => p.value > 0).map((p) => <i key={p.name} style={{ flex: p.value, background: p.color }} title={`${i.intake}, ${p.name}: ${p.value}`} />)}
                        </div>
                        <span className="it"><em>{i.intake.split(" ")[0]}</em>{i.intake.split(" ")[1]}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="ov-legend"><span><i style={{ background: "var(--ov-p1)" }} />Draft</span><span><i style={{ background: "var(--ov-p2)" }} />In review</span><span><i style={{ background: "var(--ov-p3)" }} />Decided</span></div>
              </>
            )}
          </Panel>
        </div>
      </div>

      <div className="ov ov-g2">
        <Panel
          title="Decisions"
          aside={
            !loading && decided > 0 ? (
              <span className="ov-tog" role="group" aria-label="Chart type">
                <button className={mode === "donut" ? "on" : ""} aria-pressed={mode === "donut"} onClick={() => setMode("donut")}>Donut</button>
                <button className={mode === "bars" ? "on" : ""} aria-pressed={mode === "bars"} onClick={() => setMode("bars")}>Bars</button>
              </span>
            ) : undefined
          }
        >
          {loading ? <SkDonut /> : decided === 0 ? <p className="hint">No decisions yet.</p> : mode === "donut" ? (
            <Donut parts={outcomes} total={decided} caption="decisions" />
          ) : (
            <BarRows rows={outcomes.map((o) => ({ name: o.name, parts: [{ value: o.value, color: o.color, label: "decisions" }] }))} />
          )}
          {loading && <p className="hint" style={{ margin: "14px 0 0" }}><Sk w="78%" /></p>}
          {!loading && decided > 0 && <p className="hint" style={{ margin: "14px 0 0" }}>{admitted} of {decided} decisions were Admit or Admit with conditions ({pct(admitted, decided)}%).</p>}
        </Panel>
        <Panel title="Reviewer agreement with the tool">
          {loading ? (
            <div aria-hidden="true">
              <div className="ov-big"><Sk w={104} /></div>
              <div className="hint" style={{ margin: "4px 0 12px" }}><Sk w={150} /></div>
              <div className="ov-meter big"><i className="sk" style={{ width: "62%" }} /></div>
              <p className="hint" style={{ margin: "12px 0 0" }}><Sk w="92%" /><br /><Sk w="55%" /></p>
            </div>
          ) : rate === null || !a ? <p className="hint">No Yes/No answers recorded yet.</p> : (
            <>
              <div className="ov-big">{Math.round(rate * 100)}%</div>
              <div className="hint" style={{ margin: "4px 0 12px" }}>{a.reviewerAgreement.agreed} of {a.reviewerAgreement.answers} answers agreed</div>
              <div className="ov-meter big" title={`${a.reviewerAgreement.agreed} agreed, ${a.reviewerAgreement.answers - a.reviewerAgreement.agreed} did not`}><i style={{ width: `${rate * 100}%`, background: "var(--ov-count)" }} /></div>
              <p className="hint" style={{ margin: "12px 0 0" }}>Based on the reviewer&apos;s Yes/No on each result. A small number of answers does not support a general claim.</p>
            </>
          )}
        </Panel>
      </div>

      <div className="ov ov-g1">
        <Panel title="Applications over time" aside={<span className="hint">by month</span>}>
          {loading ? (
            <>
              <div className="ov-months" aria-hidden="true">
                {[0.3, 0.55, 0.4, 0.8, 0.6, 0.35, 0.5, 0.25].map((r, k) => (
                  <div className="mo" key={k}>
                    <div className="pair">
                      <div className="bar a"><i className="sk" style={{ height: `${r * 100}%` }} /></div>
                      <div className="bar b"><i className="sk" style={{ height: `${r * 55}%` }} /></div>
                    </div>
                    <span><Sk w={44} /></span>
                  </div>
                ))}
              </div>
              <div className="ov-legend"><span><i style={{ background: "var(--ov-count)" }} />Applications received</span><span><i style={{ background: "var(--ov-p3)" }} />Decisions recorded</span></div>
            </>
          ) : byMonth.length === 0 ? <p className="hint">No applications yet.</p> : (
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

      <div className="ov ov-g2">
        <Panel title={programsAll.length > TOP_PROGRAMS ? `Top ${TOP_PROGRAMS} programs` : "Programs"} aside={<span className="hint">by number of applications</span>}>
          {loading ? <SkBarRows widths={[92, 80, 66, 58, 47, 40, 31, 24, 18, 12]} /> : byProgram.length === 0 ? <p className="hint">No applications yet.</p> : <BarRows rows={byProgram.map((p) => ({ name: p.name, parts: [{ value: p.count, color: "var(--ov-count)", label: "applications" }] }))} />}
        </Panel>
        <Panel title="Most often flagged" aside={<span className="hint">latest evaluation of each application</span>}>
          {loading ? (
            <>
              <SkBarRows widths={[88, 74, 61, 50, 40, 31, 22, 14]} />
              <div className="ov-legend"><span><i style={{ background: "var(--ov-needs)" }} />Needs review</span><span><i style={{ background: "var(--ov-missing)" }} />Not found</span></div>
              <p className="hint" style={{ margin: "12px 0 0" }} aria-hidden="true"><Sk w="96%" /><br /><Sk w="70%" /></p>
            </>
          ) : flaggedRows.length === 0 ? <p className="hint">Nothing flagged yet.</p> : (
            <>
              <BarRows rows={flaggedRows.map((r) => ({ name: r.name, parts: [{ value: r.review, color: "var(--ov-needs)", label: "need review" }, { value: r.missing, color: "var(--ov-missing)", label: "not found" }] }))} />
              <div className="ov-legend"><span><i style={{ background: "var(--ov-needs)" }} />Needs review</span><span><i style={{ background: "var(--ov-missing)" }} />Not found</span></div>
              <p className="hint" style={{ margin: "12px 0 0" }}>Each subject is counted once per application. A missing file and a missing value on the same subject, such as the English test, count as one.</p>
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}

export default function Page() {
  return <View />;
}
