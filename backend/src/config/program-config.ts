import { z } from "zod";

// Everything an admin can change lives here. The rules engine reads only this object,
// so changing a setting never needs a code change.

export const DOC_TYPES = [
  "transcript",
  "degree_certificate",
  "statement",
  "english_test",
  "reference_letter",
  "resume",
  "identity",
  "recognition_letter",
] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_LABELS: Record<DocType, string> = {
  transcript: "Transcript",
  degree_certificate: "Degree certificate",
  statement: "Statement of interest",
  english_test: "English test result",
  reference_letter: "Reference letters",
  resume: "Resume",
  identity: "Identity document",
  recognition_letter: "Degree recognition letter",
};

// required: must be present. optional: may be present. off: not asked for.
const requirement = z.enum(["required", "optional", "off"]);

const englishTest = z.object({
  enabled: z.boolean(),
  minOverall: z.number().min(0),
  // Lowest allowed score on any single part (listening, reading, writing, speaking). null = no limit.
  minBand: z.number().min(0).nullable(),
});

export const programConfigSchema = z.object({
  programName: z.string().min(1),
  documents: z.object({
    transcript: requirement,
    degree_certificate: requirement,
    statement: requirement,
    english_test: requirement,
    reference_letter: requirement,
    resume: requirement,
    identity: requirement,
    recognition_letter: requirement,
  }),
  degree: z.object({
    minYears: z.number().int().min(1).max(8),
    // When a recognition letter states a different length, use that length instead.
    useRecognizedYears: z.boolean(),
    relatedFields: z.array(z.string().min(1)),
  }),
  average: z.object({
    minPercent: z.number().min(0).max(100),
    // Used when the transcript reports a GPA out of 4.0 instead of a percentage: the lowest GPA
    // that counts as meeting the minimum average. Universities convert differently, so an admin sets it.
    minGpa4: z.number().min(0).max(4),
  }),
  csGrades: z.object({
    threshold: z.number().min(0).max(100),
    // How many computer science grades below the threshold are allowed.
    maxBelow: z.number().int().min(0),
    csCodePrefixes: z.array(z.string().min(1)),
    // Which attempt counts when a course was taken more than once.
    retakePolicy: z.enum(["latest", "best", "all"]),
  }),
  coreCourses: z.object({
    minPercent: z.number().min(0).max(100),
    // How many categories may have no matching course.
    maxMissing: z.number().int().min(0),
    categories: z.array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        keywords: z.array(z.string().min(1)).min(1),
      }),
    ),
  }),
  english: z.object({
    // Results older than this are not accepted.
    maxAgeMonths: z.number().int().min(1),
    tests: z.object({
      ielts: englishTest,
      toefl: englishTest,
      duolingo: englishTest,
    }),
  }),
  letters: z.object({
    minCount: z.number().int().min(0).max(5),
    minAcademic: z.number().int().min(0).max(5),
  }),
  statement: z.object({
    minWords: z.number().int().min(0),
  }),
});

export type ProgramConfig = z.infer<typeof programConfigSchema>;

// Defaults for the Master of Applied Computing at the University of Windsor, from the public
// admission page where it states a figure. Every value here is editable by an admin.
// Values the page does not state (marked "default") are starting points to confirm with a reviewer.
export const DEFAULT_CONFIG: ProgramConfig = {
  programName: "Master of Applied Computing (MAC)",
  documents: {
    transcript: "required",
    degree_certificate: "required", // default
    statement: "required",
    english_test: "required",
    reference_letter: "required",
    resume: "optional", // default
    identity: "optional", // default
    recognition_letter: "optional", // default
  },
  degree: {
    minYears: 4,
    useRecognizedYears: true, // default
    relatedFields: [
      "computer science",
      "software engineering",
      "computer engineering",
      "information technology",
      "information systems",
      "data science",
      "mathematics",
    ],
  },
  average: { minPercent: 70, minGpa4: 3.0 }, // minGpa4 is a default to confirm with a reviewer
  csGrades: {
    threshold: 70,
    maxBelow: 4, // "fewer than 5"
    csCodePrefixes: ["CS", "CSCI", "CSIT", "COMP", "SENG", "ECE"], // default
    retakePolicy: "latest", // default
  },
  coreCourses: {
    minPercent: 60, // default
    maxMissing: 2, // default
    categories: [
      { id: "discrete", label: "Discrete Structures", keywords: ["discrete"] },
      { id: "data_structures", label: "Data Structures", keywords: ["data structures"] },
      { id: "algorithms", label: "Algorithms", keywords: ["algorithms"] },
      {
        id: "formal_languages",
        label: "Formal Languages",
        keywords: ["formal languages", "theory of computing", "theory of computation", "automata"],
      },
      { id: "databases", label: "Databases", keywords: ["database"] },
      {
        id: "computer_architecture",
        label: "Computer Architecture",
        keywords: ["computer architecture", "computer organization"],
      },
      { id: "operating_systems", label: "Operating Systems", keywords: ["operating system"] },
      {
        id: "software_engineering",
        label: "Software Engineering",
        keywords: ["software engineering", "software development"],
      },
    ],
  },
  english: {
    maxAgeMonths: 24,
    tests: {
      ielts: { enabled: true, minOverall: 6.5, minBand: 6.0 },
      toefl: { enabled: true, minOverall: 92, minBand: null },
      duolingo: { enabled: true, minOverall: 120, minBand: null },
    },
  },
  letters: { minCount: 2, minAcademic: 0 },
  statement: { minWords: 0 },
};
