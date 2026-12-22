export const DAY = 86400000;
const TERM_MONTH = { Winter: 0, Summer: 4, Fall: 8 } as const;

// The first day of an intake term, for example "Fall 2027" is 1 September 2027.
export const termStart = (intake: string) => {
  const [term, year] = intake.split(" ");
  return new Date(Date.UTC(Number(year), TERM_MONTH[term as keyof typeof TERM_MONTH], 1));
};

// When a demo application can have been created: from 240 days before its intake term (and no earlier than
// the floor), up to 20 days before the term, and never later than yesterday. For an intake far in the future
// the window would start after it ends, so it falls back to the floor and a date is never in the future.
export function creationWindow(start: Date, now: Date, floor = Date.UTC(2026, 2, 1)) {
  const to = Math.min(now.getTime() - DAY, start.getTime() - 20 * DAY);
  let from = Math.max(start.getTime() - 240 * DAY, floor);
  if (from >= to) from = Math.min(floor, to - DAY);
  return { from, to };
}
