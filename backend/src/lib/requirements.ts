// Requirements for the Master of Applied Computing (MAC) at the University of Windsor,
// taken from the program's public admission page. Confirm exact figures with Graduate Studies
// before relying on them. The number of reference letters is set to two for this demo.
import type { Requirement } from "../types.js";

export const REQUIREMENTS: Requirement[] = [
  {
    id: "degree",
    label: "Four-year degree in computer science or a related field",
    rule: "Four-year degree in computer science or a related field",
  },
  {
    id: "average",
    label: "Minimum academic average",
    rule: "At least 70%",
  },
  {
    id: "grades",
    label: "Computer science course grades",
    rule: "Fewer than 5 computer science grades below 70%",
  },
  {
    id: "english",
    label: "English proficiency",
    rule: "IELTS 6.5 (no band below 6.0, at most one band at 6.0), TOEFL iBT 92 or Duolingo 120",
  },
  {
    id: "statement",
    label: "Statement of interest",
    rule: "A statement of interest is included",
  },
  {
    id: "references",
    label: "Letters of reference",
    rule: "Two letters of reference (demo setting)",
  },
];
