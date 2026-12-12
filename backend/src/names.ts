// Compares the name printed on a document with the applicant name. It is lenient on purpose: case,
// accents, punctuation, word order and extra middle names do not matter. A person decides every doubt.

export type NameCheck = "match" | "mismatch" | "unknown";

const TITLES = new Set(["mr", "mrs", "ms", "miss", "dr", "prof", "sir"]);

function tokens(s: string): string[] {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t && !TITLES.has(t));
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length];
}

// The same word, an initial of it, or a one-letter spelling difference in a longer word (Mohamed, Mohammed).
const sameWord = (a: string, b: string) =>
  a === b || (a.length === 1 && b.startsWith(a)) || (b.length === 1 && a.startsWith(b)) || (a.length >= 5 && b.length >= 5 && distance(a, b) <= 1);

export function nameMatch(applicant: string, onDocument: string | null | undefined): NameCheck {
  if (!onDocument) return "unknown";
  const a = tokens(applicant);
  const d = tokens(onDocument);
  if (!a.length || !d.length) return "unknown"; // for example a name written in another script
  const [small, large] = a.length <= d.length ? [a, d] : [d, a];
  return small.every((t) => large.some((u) => sameWord(t, u))) ? "match" : "mismatch";
}
