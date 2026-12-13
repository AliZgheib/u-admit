// An intake is a term and a year, such as "Fall 2027". The terms are the three intakes the
// Graduate Studies MAC page lists.
export const TERMS = ["Winter", "Summer", "Fall"] as const;
export type Term = (typeof TERMS)[number];

export function parseIntake(text: string | null | undefined): { term: Term; year: number } | null {
  const m = /^(Winter|Summer|Fall) (\d{4})$/.exec(text?.trim() ?? "");
  return m ? { term: m[1] as Term, year: Number(m[2]) } : null;
}

// The years an intake may be in, counted from today: one year back, for an application from a term that has
// just passed, and five ahead. Checked in the form and again here.
export const INTAKE_YEARS_BACK = 1;
export const INTAKE_YEARS_AHEAD = 5;
export const intakeYearRange = (now = new Date()) => ({ min: now.getFullYear() - INTAKE_YEARS_BACK, max: now.getFullYear() + INTAKE_YEARS_AHEAD });

// The reason an intake is not acceptable, or null when it is.
export function intakeError(text: string, now = new Date()): string | null {
  const intake = parseIntake(text);
  if (!intake) return "Choose a term and enter a year, for example Fall 2027.";
  const { min, max } = intakeYearRange(now);
  if (intake.year < min || intake.year > max) return `The intake year must be between ${min} and ${max}.`;
  return null;
}
