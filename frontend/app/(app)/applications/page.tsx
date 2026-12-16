"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import ColumnHead from "@/components/ColumnHead";
import { useConfirm } from "@/components/Confirm";
import ExportMenu from "@/components/ExportMenu";
import FilterPanel from "@/components/FilterPanel";
import IntakeFields from "@/components/IntakeFields";
import Popover from "@/components/Popover";
import RowMenu from "@/components/RowMenu";
import { useMe } from "@/components/Shell";
import { Sk } from "@/components/Skeleton";
import { json, useApi } from "@/lib/api";
import { type Column, exportRows, filterChips, localDay, useGrid } from "@/lib/grid";
import { defaultIntake, joinIntake, TERMS } from "@/lib/intake";
import { counts, needsReview, summaryText, type ApplicationListItem, type ApplicationRow, type ProgramRow, type Summary } from "@/lib/types";

const pct = (n: number, s: Summary) => (n / Math.max(1, Object.values(counts(s)).reduce((a, b) => a + b, 0))) * 100;
const STATUS_LABEL = { draft: "Draft", in_review: "In review", decided: "Decided" } as const;

// How an evaluation reads at a glance, for filtering the Last evaluation column.
const EVALUATION = ["Not evaluated", "All checks met", "Needs review", "Items not found"] as const;
const evaluationOf = (a: ApplicationListItem): (typeof EVALUATION)[number] =>
  !a.summary ? "Not evaluated" : needsReview(a.summary) > 0 ? "Needs review" : (a.summary.missing ?? 0) > 0 ? "Items not found" : "All checks met";
// An intake sorts by year, then by term within the year.
const intakeOrder = (a: ApplicationListItem) => {
  const m = /^(\w+) (\d{4})$/.exec(a.intake ?? "");
  return m ? Number(m[2]) * 10 + TERMS.indexOf(m[1] as (typeof TERMS)[number]) : 0;
};

const COLUMNS: Column<ApplicationListItem>[] = [
  { key: "applicant", label: "Applicant", kind: "text", value: (a) => a.applicantName, fixed: true },
  { key: "program", label: "Program", kind: "choice", value: (a) => a.programName },
  { key: "intake", label: "Intake", kind: "choice", value: (a) => a.intake ?? "", sortBy: intakeOrder },
  { key: "status", label: "Status", kind: "choice", value: (a) => STATUS_LABEL[a.status], sortBy: (a) => Object.keys(STATUS_LABEL).indexOf(a.status), choices: Object.values(STATUS_LABEL) },
  {
    key: "evaluation", label: "Last evaluation", kind: "choice", value: evaluationOf, choices: [...EVALUATION],
    text: (a) => (a.summary ? summaryText(a.summary) : "Not evaluated"),
    // Fewest problems first; an application that was never evaluated comes before any that was.
    sortBy: (a) => (a.summary ? 1 + needsReview(a.summary) * 1000 + (a.summary.missing ?? 0) : 0),
  },
  { key: "updated", label: "Updated", kind: "date", value: (a) => localDay(a.updatedAt), sortBy: (a) => Date.parse(a.updatedAt) },
];

function Dashboard() {
  const api = useApi();
  const router = useRouter();
  const [confirm, confirmDialog] = useConfirm();
  const isAdmin = useMe()?.role === "admin";
  const [apps, setApps] = useState<ApplicationListItem[] | null>(null);
  const grid = useGrid(apps ?? [], COLUMNS);
  const { setFilter } = grid;
  const [programs, setPrograms] = useState<ProgramRow[]>([]);
  const [programId, setProgramId] = useState("");
  const [name, setName] = useState("");
  const [term, setTerm] = useState(() => defaultIntake().term);
  const [year, setYear] = useState(() => defaultIntake().year);
  const [error, setError] = useState("");
  // Open panels: the filter being edited and the Columns list. Each remembers where to appear.
  const [panel, setPanel] = useState<{ key: string; rect: DOMRect } | null>(null);
  const [colsMenu, setColsMenu] = useState<DOMRect | null>(null);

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
    if (s === "draft" || s === "in_review" || s === "decided") setFilter("status", { picks: [STATUS_LABEL[s]] });
  }, [setFilter]);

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
    const intake = joinIntake(term, year);
    if (intake.error) {
      setError(intake.error);
      return;
    }
    try {
      const row = await api<ApplicationRow>("/applications", json("POST", { applicantName: name.trim(), intake: intake.value, programId }));
      router.push(`/applications/${row.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create");
    }
  }

  // What each column shows in a row.
  const cellOf = (key: string, a: ApplicationListItem): ReactNode => {
    switch (key) {
      case "applicant":
        return <button className="name-btn" onClick={(e) => { e.stopPropagation(); router.push(`/applications/${a.id}`); }}>{a.applicantName}</button>;
      case "program":
        return a.programName;
      case "intake":
        return a.intake ?? "";
      case "status":
        return <span className={`pill ${a.status}`}>{STATUS_LABEL[a.status]}</span>;
      case "evaluation":
        return a.summary ? (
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
        );
      case "updated":
        return new Date(a.updatedAt).toLocaleDateString();
      default:
        return null;
    }
  };
  // The same markup as a real row, with grey blocks of varied widths in place of the values.
  const skeletonCell = (key: string, i: number): ReactNode => {
    const v = (a: number, b: number, c: number) => [a, b, c][i % 3];
    switch (key) {
      case "applicant":
        return <span className="name-btn"><Sk w={v(130, 100, 150)} /></span>;
      case "program":
        return <Sk w={v(170, 210, 140)} />;
      case "intake":
        return <Sk w={78} />;
      case "status":
        return <span className="pill sk-pill">{"Decided"}</span>;
      case "evaluation":
        return (
          <>
            <div className="tally sk-tally" />
            <div className="tally-text"><Sk w={v(110, 90, 130)} /></div>
          </>
        );
      case "updated":
        return <Sk w={76} />;
      default:
        return null;
    }
  };
  const shown = grid.shown;
  const chips = filterChips(COLUMNS, grid.filters);
  const sortNote = grid.sort ? `Sorted by ${COLUMNS.find((c) => c.key === grid.sort!.key)?.label}, ${grid.sort.dir === "asc" ? "ascending" : "descending"}` : "";
  // What an export holds: the rows as shown, and a note of the filters and sorting that were on.
  const buildExport = () => ({
    title: "UAdmit: applications",
    rows: exportRows(grid.visible, shown),
    notes: [chips.length ? `Filters: ${chips.map((c) => c.text).join("; ")}` : "No filters.", ...(sortNote ? [sortNote] : [])],
  });
  return (
    <>
      {confirmDialog}
      <h1>Applications</h1>
      <p className="sub">Upload an applicant's documents, check what the tool found, and record your decision. The decision is always yours.</p>
      {error && <div className="msg err">{error}</div>}

      <div className="panel">
        <header><h2>New application</h2></header>
        {apps !== null && programs.length === 0 && <p className="hint" style={{ padding: "14px 18px 0", margin: 0 }}>This university has no program yet. {isAdmin ? "Add one under Programs, then come back to create an application." : "Ask an admin to add one."}</p>}
        <form className="body row" onSubmit={create}>
          <div><label>Program</label>
            <select value={programId} onChange={(e) => setProgramId(e.target.value)} required>
              {programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select></div>
          <div><label>Applicant name</label><input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" required /></div>
          <IntakeFields term={term} year={year} onChange={(t, y) => { setTerm(t); setYear(y); }} />
          <div className="fit"><button className="btn primary" type="submit" disabled={programs.length === 0}>Create</button></div>
        </form>
      </div>

      <div className="panel">
        <header>
          <h2>Applications</h2>
          {(apps === null || apps.length > 0) && (
            <div className="head-actions">
              <button disabled={apps === null} className={`btn${grid.hidden.length ? " on" : ""}`} aria-haspopup="menu" onClick={(e) => setColsMenu(e.currentTarget.getBoundingClientRect())}>Columns{grid.hidden.length ? ` (${grid.hidden.length} hidden)` : ""}</button>
              <ExportMenu build={buildExport} filename="uadmit-applications" disabled={apps === null || shown.length === 0} />
            </div>
          )}
        </header>
        {apps === null ? (
          <table className="grid-table" aria-hidden="true" style={{ pointerEvents: "none" }}>
            <thead>
              <tr>
                {grid.visible.map((col) => (
                  <ColumnHead key={col.key} col={col} sort={null} filterOn={false} onSort={() => {}} onSortTo={() => {}} onFilter={() => {}} onHide={() => {}} />
                ))}
                {isAdmin && <th />}
              </tr>
            </thead>
            <tbody>
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <tr key={i}>
                  {grid.visible.map((col) => <td key={col.key}>{skeletonCell(col.key, i)}</td>)}
                  {isAdmin && <td />}
                </tr>
              ))}
            </tbody>
          </table>
        ) : apps.length === 0 ? (
          <div className="empty">No applications yet. Create the first one above.</div>
        ) : (
          <>
            {chips.length > 0 && <div className="grid-tools">
              {chips.map((c) => (
                <span key={c.key} className="chip">
                  <button className="chip-text" aria-label={`Edit filter: ${c.text}`} onClick={(e) => setPanel({ key: c.key, rect: e.currentTarget.getBoundingClientRect() })}>{c.text}</button>
                  <button aria-label={`Remove filter: ${c.text}`} onClick={() => setFilter(c.key, null)}>{"\u00D7"}</button>
                </span>
              ))}
              <button className="link-btn" onClick={grid.clearFilters}>Clear all</button>
              <span className="grid-count-line">Showing {shown.length} of {apps.length}</span>
            </div>}
            {shown.length === 0 ? (
              <div className="empty">No applications match the filters.</div>
            ) : (
              <table className="grid-table">
                <thead>
                  <tr>
                    {grid.visible.map((col) => (
                      <ColumnHead
                        key={col.key}
                        col={col}
                        sort={grid.sort}
                        filterOn={!!grid.filters[col.key]}
                        onSort={() => grid.toggleSort(col.key)}
                        onSortTo={(dir) => grid.sortTo(col.key, dir)}
                        onFilter={(rect) => setPanel({ key: col.key, rect })}
                        onHide={() => grid.hide(col.key)}
                      />
                    ))}
                    {isAdmin && <th />}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((a) => (
                    <tr key={a.id} className="clickable" onClick={() => router.push(`/applications/${a.id}`)}>
                      {grid.visible.map((col) => <td key={col.key}>{cellOf(col.key, a)}</td>)}
                      {isAdmin && (
                        <td style={{ textAlign: "right" }} onClick={(e) => e.stopPropagation()}>
                          <RowMenu
                            label={`Actions for ${a.applicantName}`}
                            items={[
                              { label: "Delete", danger: true, onSelect: () => remove(a) },
                            ]}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      {panel && (
        <FilterPanel
          col={COLUMNS.find((c) => c.key === panel.key)!}
          rows={apps ?? []}
          filter={grid.filters[panel.key]}
          anchor={panel.rect}
          onFilter={(f) => setFilter(panel.key, f)}
          onClose={() => setPanel(null)}
        />
      )}
      {colsMenu && (
        <Popover anchor={colsMenu} align="right" label="Show or hide columns" onClose={() => setColsMenu(null)}>
          <h4 className="pop-title">Columns</h4>
          <div className="grid-choices">
            {COLUMNS.map((c) => (
              <label key={c.key} className="inline">
                <input type="checkbox" checked={!grid.hidden.includes(c.key)} disabled={c.fixed} onChange={() => (grid.hidden.includes(c.key) ? grid.show(c.key) : grid.hide(c.key))} />
                <span className="grid-choice-name">{c.label}</span>
              </label>
            ))}
          </div>
          <div className="grid-pop-foot">
            <button className="link-btn" disabled={grid.hidden.length === 0} onClick={grid.showAll}>Show all</button>
            <button className="btn small" onClick={() => setColsMenu(null)}>Done</button>
          </div>
        </Popover>
      )}
    </>
  );
}

export default function Page() {
  return (
    <Dashboard />
  );
}
