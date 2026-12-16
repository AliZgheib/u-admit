"use client";

import Popover from "@/components/Popover";
import { choicesOf, isActive, type Column, type ColumnFilter } from "@/lib/grid";

// The settings of one column's filter: text, a list of choices, or a date range. Changes apply as you make them.
export default function FilterPanel<T>({ col, rows, filter, anchor, onFilter, onClose }: { col: Column<T>; rows: T[]; filter: ColumnFilter | undefined; anchor: DOMRect; onFilter: (f: ColumnFilter | null) => void; onClose: () => void }) {
  const set = (patch: ColumnFilter) => onFilter({ ...filter, ...patch });
  const choices = col.kind === "choice" ? choicesOf(col, rows) : [];
  return (
    <Popover anchor={anchor} label={`Filter ${col.label}`} onClose={onClose}>
      <h4 className="pop-title">Filter {col.label}</h4>
      {col.kind === "text" && <input autoFocus placeholder={`${col.label} contains...`} value={filter?.text ?? ""} onChange={(e) => set({ text: e.target.value })} />}
      {col.kind === "choice" && (
        <div className="grid-choices">
          {choices.length === 0 && <p className="hint" style={{ margin: 0 }}>Nothing to choose from.</p>}
          {choices.map((c) => {
            const on = filter?.picks?.includes(c.value) ?? false;
            return (
              <label key={c.value} className="inline">
                <input type="checkbox" checked={on} onChange={() => set({ picks: on ? (filter?.picks ?? []).filter((p) => p !== c.value) : [...(filter?.picks ?? []), c.value] })} />
                <span className="grid-choice-name">{c.value}</span>
                <span className="grid-count">{c.count}</span>
              </label>
            );
          })}
        </div>
      )}
      {col.kind === "date" && (
        <div className="grid-dates">
          <label>From<input type="date" value={filter?.from ?? ""} max={filter?.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
          <label>To<input type="date" value={filter?.to ?? ""} min={filter?.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
        </div>
      )}
      <div className="grid-pop-foot">
        <button className="link-btn" disabled={!isActive(filter)} onClick={() => onFilter(null)}>Clear</button>
        <button className="btn small" onClick={onClose}>Done</button>
      </div>
    </Popover>
  );
}
