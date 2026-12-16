"use client";

import { useState } from "react";
import Popover from "@/components/Popover";
import type { Column, Sort } from "@/lib/grid";

// A table header cell. The column name sorts when clicked, with an arrow that shows the direction.
// The three dots on the right open a menu: sort ascending, sort descending, filter, hide column.
export default function ColumnHead<T>({
  col,
  sort,
  filterOn,
  onSort,
  onSortTo,
  onFilter,
  onHide,
}: {
  col: Column<T>;
  sort: Sort;
  filterOn: boolean;
  onSort: () => void;
  onSortTo: (dir: "asc" | "desc") => void;
  onFilter: (anchor: DOMRect) => void;
  onHide: () => void;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const dir = sort?.key === col.key ? sort.dir : null;
  // Close the menu, then do what was chosen.
  const done = (fn: () => void) => () => {
    setAnchor(null);
    fn();
  };
  return (
    <th aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : "none"}>
      <div className="th-in">
        <button className="th-sort" onClick={onSort} title={`Sort by ${col.label}`}>
          {col.label}
          <span className={`th-arrow ${dir ?? ""}`} aria-hidden="true">{dir === "desc" ? "▼" : "▲"}</span>
        </button>
        <button
          className={`th-dots${filterOn ? " on" : ""}`}
          aria-haspopup="menu"
          aria-expanded={!!anchor}
          aria-label={`${col.label} column menu${filterOn ? " (filter on)" : ""}`}
          onClick={(e) => setAnchor(anchor ? null : e.currentTarget.getBoundingClientRect())}
        >
          {"⋮"}
        </button>
      </div>
      {anchor && (
        <Popover anchor={anchor} align="right" label={`${col.label} column menu`} onClose={() => setAnchor(null)}>
          <div className="pop-menu" role="menu">
            <button role="menuitem" className={dir === "asc" ? "cur" : ""} onClick={done(() => onSortTo("asc"))}>{"▲"} Sort ascending</button>
            <button role="menuitem" className={dir === "desc" ? "cur" : ""} onClick={done(() => onSortTo("desc"))}>{"▼"} Sort descending</button>
            {!col.noFilter && <button role="menuitem" onClick={() => { const a = anchor; setAnchor(null); onFilter(a); }}>Filter{filterOn ? " (on)" : ""}...</button>}
            {!col.fixed && <button role="menuitem" onClick={done(onHide)}>Hide column</button>}
          </div>
        </Popover>
      )}
    </th>
  );
}
