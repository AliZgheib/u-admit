// An intake is a term and a year, such as "Fall 2027". Mirrors backend/src/rules/intake.ts.
export const TERMS = ["Winter", "Summer", "Fall"] as const;
const YEARS_BACK = 1;
const YEARS_AHEAD = 5;

export const intakeYearRange = (now = new Date()) => ({ min: now.getFullYear() - YEARS_BACK, max: now.getFullYear() + YEARS_AHEAD });

// The term running now (Winter from January, Summer from May, Fall from September), to start the form from.
export function defaultIntake(now = new Date()): { term: string; year: string } {
  const m = now.getMonth();
  return { term: m < 4 ? "Winter" : m < 8 ? "Summer" : "Fall", year: String(now.getFullYear()) };
}

export function splitIntake(text: string | null | undefined): { term: string; year: string } {
  const m = /^(Winter|Summer|Fall) (\d{4})$/.exec(text ?? "");
  return m ? { term: m[1], year: m[2] } : defaultIntake();
}

// The value to save, or the reason it cannot be. The intake is required.
export function joinIntake(term: string, year: string, now = new Date()): { value: string | null; error: string | null } {
  if (!term) return { value: null, error: "Choose the intake term." };
  const { min, max } = intakeYearRange(now);
  const n = Number(year);
  if (!/^\d{4}$/.test(year.trim()) || !Number.isInteger(n) || n < min || n > max) {
    return { value: null, error: `Enter an intake year between ${min} and ${max}.` };
  }
  return { value: `${term} ${n}`, error: null };
}
