import type { DocType } from "../config/program-config.js";

// Facts are what staff have confirmed from the documents. The rules engine only reads facts and
// the program settings. It never reads the documents themselves, and it never decides anyone's outcome.

export interface Course {
  code: string;
  title: string;
  percent: number | null; // null when there is no grade (withdrawn, in progress)
  status: "completed" | "failed" | "withdrawn" | "in_progress";
  term?: string;
  credits?: number; // the course's credit or unit value, when the transcript shows it
  year?: number; // the year of study it belongs to, 1 for the first, when the transcript shows it
}

export interface EnglishResult {
  test: "ielts" | "toefl" | "toefl_2026" | "duolingo" | "pearson" | "tef" | "tcf" | "delf";
  overall: number;
  bands?: { listening: number; reading: number; writing: number; speaking: number };
  testDate: string; // YYYY-MM-DD
  sourceDocId?: string; // the uploaded file these values were read from
}

export interface Facts {
  documents: DocType[]; // document types uploaded for this application
  degree?: {
    title: string;
    field: string;
    programYears?: number; // only when the document states it
    level?: "bachelor" | "master" | "doctorate"; // only when the degree's name states it
    country?: string; // of the institution that awarded it
    awardedOn?: string; // YYYY-MM-DD
    sourceDocId?: string;
  };
  transcript?: {
    // The overall average as the transcript states it: a percentage, or a GPA out of 4.0.
    average?: { value: number; scale: "percent" | "gpa4" };
    // Percent over the program's final years of study (its lastYears setting), entered by staff when the overall average falls short.
    lastYearsAverage?: number;
    courses: Course[];
    sourceDocId?: string;
  };
  english: EnglishResult[];
  statement?: { wordCount?: number }; // present when a statement was uploaded. The count is optional
  letters: object[]; // one entry per uploaded letter. Only the count is used
  // The application's intake, such as "Fall 2027". Filled in by the server, never typed in.
  intake?: string;
  // Filled in by the server from the uploaded files, never typed in. One entry per file that was read.
  documentNames?: { type: DocType; filename: string; holderName: string | null; status: "match" | "mismatch" | "unknown" }[];
}

// unclear: something was found but a person has to supply or confirm a missing piece.
export type Status = "met" | "concern" | "missing" | "unclear";

export interface RuleResult {
  id: string;
  label: string;
  rule: string; // the setting in words, so the reviewer sees what was applied
  required: boolean; // false for optional documents
  status: Status;
  value: string; // what was found
  notes: string[];
}

export interface Evaluation {
  summary: Record<Status, number>; // counts required items only
  results: RuleResult[];
}
