// An intake is a term and a year, such as "Fall 2027". The terms are the three intakes the
// Graduate Studies MAC page lists.
export const TERMS = ["Winter", "Summer", "Fall"] as const;
export type Term = (typeof TERMS)[number];

export function parseIntake(text: string | null | undefined): { term: Term; year: number } | null {
  const m = /^(Winter|Summer|Fall) (\d{4})$/.exec(text?.trim() ?? "");
  return m ? { term: m[1] as Term, year: Number(m[2]) } : null;
}
