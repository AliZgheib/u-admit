// Shapes returned by the API. They mirror the backend; the backend is the source of truth.

export const DOC_TYPES = [
  "statement",
  "degree_certificate",
  "transcript",
  "english_test",
  "french_test",
  "reference_letter",
  "resume",
  "identity",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_LABELS: Record<DocType, string> = {
  transcript: "Transcript",
  degree_certificate: "Degree certificate",
  statement: "Statement of interest",
  english_test: "English test result",
  french_test: "French test result",
  reference_letter: "Reference letters",
  resume: "Resume",
  identity: "Identity document",
};

export type Requirement = "required" | "optional" | "off";
// Mirrors TEST_INFO in backend/src/config/program-config.ts. A CEFR test reports a level (A1 to C2),
// which is stored as its position, A1 = 1 up to C2 = 6.
export type Language = "english" | "french";
export const TEST_INFO = {
  ielts: { label: "IELTS", language: "english", cefr: false, neverExpires: false },
  toefl: { label: "TOEFL iBT, 0 to 120 (taken before 21 Jan 2026)", language: "english", cefr: false, neverExpires: false },
  toefl_2026: { label: "TOEFL iBT, 1 to 6 (taken from 21 Jan 2026)", language: "english", cefr: false, neverExpires: false },
  duolingo: { label: "Duolingo", language: "english", cefr: false, neverExpires: false },
  pearson: { label: "Pearson (PTE Academic)", language: "english", cefr: false, neverExpires: false },
  tef: { label: "TEF Canada", language: "french", cefr: true, neverExpires: false },
  tcf: { label: "TCF Canada", language: "french", cefr: true, neverExpires: false },
  delf: { label: "DELF / DALF", language: "french", cefr: true, neverExpires: true },
} as const;
export type TestKey = keyof typeof TEST_INFO;
export const TEST_KEYS = Object.keys(TEST_INFO) as TestKey[];
export const TEST_LABELS = Object.fromEntries(TEST_KEYS.map((k) => [k, TEST_INFO[k].label])) as Record<TestKey, string>;
export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
// The tests a program asks for: those of each language whose document is not "Not asked for".
export const testsFor = (documents: Record<DocType, Requirement>): TestKey[] =>
  TEST_KEYS.filter((k) => documents[TEST_INFO[k].language === "english" ? "english_test" : "french_test"] !== "off");

export interface EnglishSetting {
  enabled: boolean;
  minOverall: number;
  minBand: number | null;
  maxAtMin: number | null; // how many parts may sit exactly at minBand; null = no limit
}

// A published source of a check's rule: a link (null for UAdmit's own checks) and its words, quoted exactly.
export interface Source {
  label: string;
  url: string | null;
  quote: string | null;
}

export interface ProgramConfig {
  programName: string;
  documents: Record<DocType, Requirement>;
  degree: { minYears: number; relatedFields: string[]; minLevel: "bachelor" | "master" | null }; // minLevel null = any level
  // lastYearsPercent: null = second route not offered. lastYears: how many final years it covers.
  average: { minPercent: number; minGpa4: number; lastYearsPercent: number | null; lastYears: number };
  mainSubject: { lowGradeBelow: number; maxLowGrades: number; codePrefixes: string[]; retakePolicy: "latest" | "best" | "all" };
  failedCourses: { maxAllowed: number | null }; // failed main-subject courses not passed later; null = not checked
  requiredSubjects: { minPercent: number; maxMissing: number; subjects: { id: string; label: string; keywords: string[] }[] };
  languageTests: {
    maxAgeMonths: number;
    validAtTermStart: boolean;
    // No test after a recent degree from one of these countries. Empty lists = no exemption.
    exemption: { countries: string[]; countriesIfTaughtInEnglish: string[]; withinYears: number };
    tests: Record<TestKey, EnglishSetting>;
  };
  letters: { minCount: number };
  statement: { minWords: number };
  termStartMonth: { winter: number; summer: number; fall: number }; // 1 to 12
  sources?: Record<string, Source[]>; // by check id, and "documents" for the documents asked for
}

export interface Course {
  code: string;
  title: string;
  percent: number | null;
  status: "completed" | "failed" | "withdrawn" | "in_progress";
  term?: string;
  credits?: number; // as the transcript shows it
  year?: number; // year of study, 1 for the first
}

export interface EnglishResult {
  test: TestKey;
  overall: number;
  bands?: { listening: number; reading: number; writing: number; speaking: number };
  testDate: string;
  sourceDocId?: string;
}

export interface Facts {
  documents: DocType[]; // filled in by the server from the uploads
  degree?: { title: string; field: string; programYears?: number; level?: "bachelor" | "master" | "doctorate"; country?: string; awardedOn?: string; sourceDocId?: string };
  transcript?: { average?: { value: number; scale: "percent" | "gpa4" }; lastYearsAverage?: number; courses: Course[]; sourceDocId?: string };
  english: EnglishResult[];
  statement?: { wordCount?: number };
  letters: object[];
}

export type Status = "met" | "concern" | "missing" | "unclear";

// Older evaluations were saved before the "needs input" status existed, so a count can be absent.
export type Summary = Partial<Record<Status, number>>;
export const counts = (s: Summary) => ({ met: s.met ?? 0, concern: s.concern ?? 0, missing: s.missing ?? 0, unclear: s.unclear ?? 0 });
// A shortfall and an incomplete check look the same on screen: both need a reviewer to look.
export const needsReview = (s: Summary) => (s.concern ?? 0) + (s.unclear ?? 0);
export const summaryText = (s: Summary) => `${s.met ?? 0} met, ${needsReview(s)} need review, ${s.missing ?? 0} not found`;

export interface RuleResult {
  id: string;
  label: string;
  rule: string;
  required: boolean;
  status: Status;
  value: string;
  notes: string[];
}

export interface Evaluation {
  summary: Summary;
  results: RuleResult[];
}

export interface EvaluationRow {
  id: string;
  applicationId: string;
  programVersion: number;
  // The settings the evaluation used. Only the sources are read here, so a result keeps the sources of its day.
  configSnapshot?: { sources?: Record<string, Source[]> };
  result: Evaluation;
  createdBy: string;
  createdAt: string;
}

export interface ApplicationRow {
  id: string;
  applicantName: string;
  intake: string | null;
  status: "draft" | "in_review" | "decided";
  facts: Facts;
  updatedAt: string;
}

export interface ProgramRow {
  id: string;
  name: string;
  version: number;
  config: ProgramConfig;
  updatedAt: string;
}

export interface ApplicationListItem {
  id: string;
  applicantName: string;
  intake: string | null;
  programName: string;
  status: ApplicationRow["status"];
  updatedAt: string;
  summary: Summary | null;
}

export interface DecisionRow {
  id: string;
  outcome: Outcome;
  note: string | null;
  decidedBy: string;
  decidedAt: string;
}

export const OUTCOMES = ["admit", "admit_conditionally", "request_documents", "do_not_admit"] as const;
export type Outcome = (typeof OUTCOMES)[number];
export const OUTCOME_LABELS: Record<Outcome, string> = {
  admit: "Admit",
  admit_conditionally: "Admit with conditions",
  request_documents: "Request more documents",
  do_not_admit: "Do not admit",
};

export interface Analytics {
  applications: { total: number; byStatus: Record<string, number> };
  // Optional so the page still works while an older server is answering.
  byProgram?: { name: string; count: number }[];
  byIntake?: { intake: string; count: number; draft?: number; inReview?: number; decided?: number }[];
  byMonth?: { month: string; created: number; decided: number }[];
  decisions: { total: number; byOutcome: Record<string, number> };
  mostFlagged: { id: string; label: string; concern: number; missing: number; unclear?: number }[];
  reviewerAgreement: { answers: number; agreed: number; rate: number | null };
}

export interface DocumentRow {
  id: string;
  applicationId: string;
  type: DocType;
  filename: string;
  contentType: string;
  sizeBytes: number;
  extracted: unknown;
  // The name the reader found on the document, and how it compares with the applicant. nameCheck is null
  // when the file was not read, or was read before names were captured.
  holderName?: string | null;
  nameCheck?: "match" | "mismatch" | "unknown" | null;
  confirmed: boolean;
  uploadedAt: string;
}
