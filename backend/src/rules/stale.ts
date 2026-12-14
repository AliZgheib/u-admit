import type { Facts } from "./types.js";

// Whether an evaluation still describes the application. Results are kept as they were run, so after a new
// document, edited facts or new program settings they are old, not wrong: the page asks to evaluate again.
export interface ChangedSince {
  facts: boolean;
  settings: boolean;
}

// The same facts can come back in another order: the database does not keep the key order of stored JSON,
// and the files behind documents and documentNames are read in no set order. Both sides are put in one
// order before they are compared.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return Object.fromEntries(entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([k, v]) => [k, canonical(v)]));
  }
  return value;
}

const sortedBy = <T>(items: T[] | undefined) => items?.map((x) => JSON.stringify(canonical(x))).sort();

function comparable(f: Facts): string {
  return JSON.stringify(canonical({ ...f, documents: sortedBy(f.documents), documentNames: sortedBy(f.documentNames) }));
}

// evaluated: the facts and program version an evaluation used. current: the facts it would use now.
export function changedSince(evaluated: { factsSnapshot: Facts; programVersion: number }, current: Facts, programVersion: number): ChangedSince {
  return { facts: comparable(evaluated.factsSnapshot) !== comparable(current), settings: evaluated.programVersion !== programVersion };
}
