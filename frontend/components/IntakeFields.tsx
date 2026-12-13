"use client";

import { intakeYearRange, TERMS } from "@/lib/intake";

// A term and a year. Both are required.
export default function IntakeFields({ term, year, onChange }: { term: string; year: string; onChange: (term: string, year: string) => void }) {
  const { min, max } = intakeYearRange();
  return (
    <>
      <div className="intake-term"><label>Intake term</label>
        <select value={term} required onChange={(e) => onChange(e.target.value, year)}>
          {TERMS.map((t) => <option key={t} value={t}>{t}</option>)}
        </select></div>
      <div className="intake-year"><label>Intake year</label>
        <input type="number" inputMode="numeric" min={min} max={max} step={1} value={year} required onChange={(e) => onChange(term, e.target.value)} /></div>
    </>
  );
}
