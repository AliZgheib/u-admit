import { useCallback, useMemo, useState } from "react";

// Sorting and filtering for a table, per column, with no outside library.
// A page describes its columns once; the hook returns the rows to show.

export type ColumnKind = "text" | "choice" | "date";

export interface Column<T> {
  key: string;
  label: string;
  kind: ColumnKind;
  // The text a filter looks at. A date column gives it as yyyy-mm-dd.
  value: (row: T) => string;
  // What the column sorts by. Defaults to value.
  sortBy?: (row: T) => string | number;
  // The text written to an export. Defaults to value.
  text?: (row: T) => string;
  // A choice column: the choices in the order to list them. Defaults to the values found, in sort order.
  choices?: string[];
  // The column cannot be hidden.
  fixed?: boolean;
  // The column has no filter of its own because the page filters it elsewhere.
  noFilter?: boolean;
}

export interface ColumnFilter {
  text?: string; // text column: the row's value contains this
  picks?: string[]; // choice column: the row's value is one of these
  from?: string; // date column: on or after this day (yyyy-mm-dd)
  to?: string; // date column: on or before this day
}

export type Sort = { key: string; dir: "asc" | "desc" } | null;

// A date as yyyy-mm-dd in the viewer's own time zone. Built by hand so it never depends on how a browser formats a locale.
export function localDay(value: string | number | Date): string {
  const d = new Date(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function isActive(f: ColumnFilter | undefined): boolean {
  return !!f && (!!f.text?.trim() || !!f.picks?.length || !!f.from || !!f.to);
}

export function matches<T>(col: Column<T>, f: ColumnFilter | undefined, row: T): boolean {
  if (!isActive(f)) return true;
  const v = col.value(row);
  if (f!.text?.trim() && !v.toLowerCase().includes(f!.text.trim().toLowerCase())) return false;
  if (f!.picks?.length && !f!.picks.includes(v)) return false;
  if (f!.from && (v === "" || v < f!.from)) return false;
  if (f!.to && (v === "" || v > f!.to)) return false;
  return true;
}

const compare = (a: string | number, b: string | number): number =>
  typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });

export function applyGrid<T>(rows: T[], columns: Column<T>[], filters: Record<string, ColumnFilter>, sort: Sort): T[] {
  const kept = rows.filter((row) => columns.every((c) => matches(c, filters[c.key], row)));
  const col = sort && columns.find((c) => c.key === sort.key);
  if (!sort || !col) return kept;
  const by = col.sortBy ?? col.value;
  const sign = sort.dir === "asc" ? 1 : -1;
  // Array.sort is stable, so rows that tie keep the order they came in.
  return [...kept].sort((a, b) => sign * compare(by(a), by(b)));
}

// The choices to offer for a choice column, each with how many rows have it.
export function choicesOf<T>(col: Column<T>, rows: T[]): { value: string; count: number }[] {
  const found = new Map<string, { count: number; order: string | number }>();
  for (const row of rows) {
    const v = col.value(row);
    if (v === "") continue;
    const cur = found.get(v);
    if (cur) cur.count++;
    else found.set(v, { count: 1, order: (col.sortBy ?? col.value)(row) });
  }
  const values = col.choices ? col.choices.filter((c) => found.has(c)) : [...found.keys()].sort((a, b) => compare(found.get(a)!.order, found.get(b)!.order));
  return values.map((value) => ({ value, count: found.get(value)!.count }));
}

// One short line for each filter that is on, such as "Status: Draft, In review". Shown as chips and written on exports.
export function filterChips<T>(columns: Column<T>[], filters: Record<string, ColumnFilter>): { key: string; text: string }[] {
  const out: { key: string; text: string }[] = [];
  for (const c of columns) {
    const f = filters[c.key];
    if (!isActive(f)) continue;
    if (f!.text?.trim()) out.push({ key: c.key, text: `${c.label} contains "${f!.text.trim()}"` });
    else if (f!.picks?.length) out.push({ key: c.key, text: `${c.label}: ${f!.picks.join(", ")}` });
    else out.push({ key: c.key, text: `${c.label}: ${f!.from && f!.to ? `${f!.from} to ${f!.to}` : f!.from ? `from ${f!.from}` : `until ${f!.to}`}` });
  }
  return out;
}

// The header row and one row of text per record, for the visible columns, ready to export.
export function exportRows<T>(columns: Column<T>[], rows: T[]): string[][] {
  return [columns.map((c) => c.label), ...rows.map((r) => columns.map((c) => (c.text ?? c.value)(r)))];
}

// Sort cycles ascending, descending, then back to the original order.
export function nextSort(current: Sort, key: string): Sort {
  if (!current || current.key !== key) return { key, dir: "asc" };
  return current.dir === "asc" ? { key, dir: "desc" } : null;
}

export function useGrid<T>(rows: T[], columns: Column<T>[]) {
  const [filters, setFilters] = useState<Record<string, ColumnFilter>>({});
  const [sort, setSort] = useState<Sort>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  // The actions keep the same identity between renders, so a page can safely list one in an effect's dependencies.
  const toggleSort = useCallback((key: string) => setSort((s) => nextSort(s, key)), []);
  const sortTo = useCallback((key: string, dir: "asc" | "desc") => setSort({ key, dir }), []);
  const clearSort = useCallback(() => setSort(null), []);
  const hide = useCallback((key: string) => {
    setHidden((h) => (h.includes(key) ? h : [...h, key]));
    setSort((s) => (s && s.key === key ? null : s));
  }, []);
  const show = useCallback((key: string) => setHidden((h) => h.filter((k) => k !== key)), []);
  const showAll = useCallback(() => setHidden([]), []);
  const setFilter = useCallback(
    (key: string, f: ColumnFilter | null) =>
      setFilters((all) => {
        const next = { ...all };
        if (f && isActive(f)) next[key] = f;
        else delete next[key];
        return next;
      }),
    [],
  );
  const clearFilters = useCallback(() => setFilters({}), []);
  const shown = useMemo(() => applyGrid(rows, columns, filters, sort), [rows, columns, filters, sort]);
  const visible = useMemo(() => columns.filter((c) => !hidden.includes(c.key)), [columns, hidden]);
  const activeCount = columns.filter((c) => isActive(filters[c.key])).length;
  return {
    shown,
    visible,
    hidden,
    sort,
    filters,
    activeCount,
    toggleSort,
    sortTo,
    clearSort,
    hide,
    show,
    showAll,
    setFilter,
    clearFilters,
  };
}
