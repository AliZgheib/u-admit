import { z } from "zod";
import { calendar, E1, EXEMPTION, NAME_CHECK, TEST_AGE, TRANSCRIPTS, W1, W2, W3 } from "./uwindsor-sources.js";

// Everything an admin can change lives here. The rules engine reads only this object,
// so changing a setting never needs a code change.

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

// required: must be present. optional: may be present. off: not asked for.
const requirement = z.enum(["required", "optional", "off"]);
const month = z.number().int().min(1).max(12);
// A published source: its name, a link (null for UAdmit's own checks) and the words it uses, quoted exactly.
const source = z.object({ label: z.string().min(1), url: z.url().nullable(), quote: z.string().nullable() });

// The tests the tool knows. A program accepts the tests of its language. A CEFR test reports a level
// (A1 to C2) instead of a score; a level is stored as its position, A1 = 1 up to C2 = 6.
export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type Language = "english" | "french";
export const TEST_INFO = {
  ielts: { label: "IELTS", language: "english", cefr: false, neverExpires: false },
  // TOEFL iBT moved from a 0 to 120 scale to a 1 to 6 scale on 21 January 2026 (ETS), so each scale is
  // its own test with its own minimums. A report's date says which scale it uses.
  toefl: { label: "TOEFL iBT, 0 to 120 (taken before 21 Jan 2026)", language: "english", cefr: false, neverExpires: false },
  toefl_2026: { label: "TOEFL iBT, 1 to 6 (taken from 21 Jan 2026)", language: "english", cefr: false, neverExpires: false },
  duolingo: { label: "Duolingo", language: "english", cefr: false, neverExpires: false },
  pearson: { label: "Pearson (PTE Academic)", language: "english", cefr: false, neverExpires: false },
  tef: { label: "TEF Canada", language: "french", cefr: true, neverExpires: false },
  tcf: { label: "TCF Canada", language: "french", cefr: true, neverExpires: false },
  delf: { label: "DELF / DALF", language: "french", cefr: true, neverExpires: true }, // a diploma, valid for life
} as const satisfies Record<string, { label: string; language: Language; cefr: boolean; neverExpires: boolean }>;
export type TestKey = keyof typeof TEST_INFO;

const englishTest = z.object({
  enabled: z.boolean(),
  minOverall: z.number().min(0),
  // Lowest allowed score on any single part (listening, reading, writing, speaking). null = no limit.
  minBand: z.number().min(0).nullable(),
  // How many parts may sit exactly at that lowest score. null = no limit.
  maxAtMin: z.number().int().min(0).max(4).nullable().default(null),
});

export const programConfigSchema = z.object({
  programName: z.string().min(1),
  documents: z.object({
    transcript: requirement,
    degree_certificate: requirement,
    statement: requirement,
    english_test: requirement,
    // Off for a program saved before French tests were added, so its results do not change.
    french_test: requirement.default("off"),
    reference_letter: requirement,
    resume: requirement,
    identity: requirement,
  }),
  degree: z.object({
    // 0 = no minimum length.
    minYears: z.number().int().min(0).max(8),
    relatedFields: z.array(z.string().min(1)),
    // The lowest degree level accepted, such as a master's for a PhD. null = any level, as before this setting.
    minLevel: z.enum(["bachelor", "master"]).nullable().default(null),
  }),
  average: z.object({
    minPercent: z.number().min(0).max(100),
    // Used when the transcript reports a GPA out of 4.0 instead of a percentage: the lowest GPA
    // that counts as meeting the minimum average. Universities convert differently, so an admin sets it.
    minGpa4: z.number().min(0).max(4),
    // A second route: at least this average (%) over the final years of study. null = not offered.
    lastYearsPercent: z.number().min(0).max(100).nullable().default(null),
    // How many final years that route covers. 3 for a program saved before this setting, as it was then.
    lastYears: z.number().int().min(1).max(4).default(3),
  }),
  // Courses in the main subject: those whose code starts with one of the prefixes.
  mainSubject: z.object({
    // A grade below this (%) is a low grade.
    lowGradeBelow: z.number().min(0).max(100),
    // How many low grades in the main subject are allowed.
    maxLowGrades: z.number().int().min(0),
    codePrefixes: z.array(z.string().min(1)),
    // Which attempt counts when a course was taken more than once.
    retakePolicy: z.enum(["latest", "best", "all"]),
  }),
  // A failed main-subject course that was not passed on a later attempt. null = not checked.
  failedCourses: z.object({ maxAllowed: z.number().int().min(0).nullable() }).default({ maxAllowed: null }),
  // Subjects the applicant is expected to have studied, found by words in course titles.
  requiredSubjects: z.object({
    minPercent: z.number().min(0).max(100),
    // How many subjects may have no matching course.
    maxMissing: z.number().int().min(0),
    subjects: z.array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        keywords: z.array(z.string().min(1)).min(1),
      }),
    ),
  }),
  // The accepted language tests (English and French) and how old a result may be.
  languageTests: z.object({
    // Results older than this are not accepted.
    maxAgeMonths: z.number().int().min(1),
    // Measure that age to the start of the applicant's term instead of to today. Needs the intake.
    validAtTermStart: z.boolean().default(false),
    // No test is needed after a recent degree from one of these countries. Empty lists = no exemption.
    exemption: z
      .object({
        countries: z.array(z.string().min(1)),
        // Exempt only if the degree was taught in English, which the reviewer confirms.
        countriesIfTaughtInEnglish: z.array(z.string().min(1)),
        withinYears: z.number().int().min(1).max(10),
      })
      .default({ countries: [], countriesIfTaughtInEnglish: [], withinYears: 2 }),
    tests: z.object({
      ielts: englishTest,
      toefl: englishTest,
      // Off for a program saved before the 1 to 6 scale was added, so its results do not change.
      toefl_2026: englishTest.default({ enabled: false, minOverall: 4.5, minBand: null, maxAtMin: null }),
      duolingo: englishTest,
      // Off for a program saved before Pearson was added, so its results do not change.
      pearson: englishTest.default({ enabled: false, minOverall: 65, minBand: null, maxAtMin: null }),
      // French tests, used only when a program asks for the French test document. Levels are CEFR positions (4 = B2).
      tef: englishTest.default({ enabled: false, minOverall: 4, minBand: null, maxAtMin: null }),
      tcf: englishTest.default({ enabled: false, minOverall: 4, minBand: null, maxAtMin: null }),
      delf: englishTest.default({ enabled: false, minOverall: 4, minBand: null, maxAtMin: null }),
    }),
  }),
  letters: z.object({
    minCount: z.number().int().min(0).max(5),
  }),
  statement: z.object({
    minWords: z.number().int().min(0),
  }),
  // The month each intake term starts (1 to 12). A term is taken to start on the 1st.
  termStartMonth: z
    .object({ winter: month, summer: month, fall: month })
    .default({ winter: 1, summer: 5, fall: 9 }),
  // Where each check's rule is published, by the check's id ("average", "english", ...), and "documents" for the
  // list of documents asked for. The results show them beside each check. A program saved before has none.
  sources: z.record(z.string(), z.array(source)).default({}),
});

export type ProgramConfig = z.infer<typeof programConfigSchema>;
export type Source = z.infer<typeof source>;

// A program saved before a setting existed gets that setting's default here. Each new setting's
// default keeps the old behaviour, so a saved program only changes when an admin changes it.
export const readConfig = (raw: unknown): ProgramConfig => programConfigSchema.parse(renamedSettings(raw));

// Programs saved before some settings were renamed still use the old names. This maps them to the new
// ones when a program is read, so nothing needs converting in the database. A setting that already has
// its new name is left alone.
function renamedSettings(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null) return raw;
  const old = raw as Record<string, unknown>;
  const out: Record<string, unknown> = { ...old };
  const move = (from: string, to: string) => {
    if (from in out && !(to in out)) out[to] = out[from];
    delete out[from];
  };
  move("english", "languageTests");
  move("backlogs", "failedCourses");
  move("csGrades", "mainSubject");
  move("coreCourses", "requiredSubjects");
  const rename = (key: string, pairs: [string, string][]) => {
    const group = out[key];
    if (typeof group !== "object" || group === null) return;
    const g: Record<string, unknown> = { ...group };
    for (const [from, to] of pairs) {
      if (from in g && !(to in g)) g[to] = g[from];
      delete g[from];
    }
    out[key] = g;
  };
  rename("mainSubject", [["threshold", "lowGradeBelow"], ["maxBelow", "maxLowGrades"], ["csCodePrefixes", "codePrefixes"]]);
  rename("requiredSubjects", [["categories", "subjects"]]);
  rename("average", [["lastThreeYearsPercent", "lastYearsPercent"]]);
  return out;
}

// The Master of Applied Computing at the University of Windsor. This is the one program the tool was built
// around. The tests use it as their example, and it is NOT the starting point for a new program (see
// NEW_PROGRAM_CONFIG). Sources, listed in docs/programs.md: the Graduate Calendar, Winter 2027 (W6) first.
// Where it is silent: the Graduate Studies MAC page (W1), the admission page for all graduate programs (W2),
// the Future Students MAC page (W3). Values no source states are marked "default", to confirm with a reviewer.
export const DEFAULT_CONFIG: ProgramConfig = {
  programName: "Master of Applied Computing (MAC)",
  documents: {
    transcript: "required", // W6: "transcripts of all undergraduate and graduate work"
    degree_certificate: "required", // default
    // W6: "a 'statement of interest' (maximum 2 pages)" describing "a major technology project". Length and
    // content are for the reviewer: the settings have no maximum.
    statement: "required",
    english_test: "required", // W6, unless exempt under W2
    french_test: "off", // for programs at universities that ask for French
    reference_letter: "required", // W2
    resume: "required", // W1: "Resume"
    identity: "off", // no source asks for an identity document
  },
  degree: {
    minYears: 4, // W6: "a 4-year bachelor degree in Computer Science or related discipline"
    relatedFields: [ // default: W6 says "related discipline" without a list
      "computer science",
      "software engineering",
      "computer engineering",
      "information technology",
      "information systems",
      "data science",
      "mathematics",
    ],
    minLevel: null,
  },
  // W6: "a minimum major average of 70% or an average of 77% or better in the last 2 years of study" (W1 and
  // W3 say 3 years; the calendar wins). minGpa4 is a default to confirm with a reviewer.
  average: { minPercent: 70, minGpa4: 3.0, lastYearsPercent: 77, lastYears: 2 },
  // W1 and W3 (the calendar is silent): "5 or more grades below 70% in computer science courses".
  mainSubject: {
    lowGradeBelow: 70,
    maxLowGrades: 4, // "fewer than 5"
    codePrefixes: ["CS", "CSCI", "CSIT", "COMP", "SENG", "ECE"], // default
    retakePolicy: "latest", // default
  },
  failedCourses: { maxAllowed: 1 }, // W1: "applicants with 2 or more backlogs in computer science core courses will not be admitted"
  // None required. W6 only says applicants "are strongly encouraged to have a demonstrated background" in some areas.
  requiredSubjects: { minPercent: 0, maxMissing: 0, subjects: [] },
  languageTests: {
    maxAgeMonths: 24, // W2: "valid for 2 years from the date the test was taken"
    validAtTermStart: true, // W2: "Tests must be valid at the beginning of the term"
    // W2: a degree "within the past two years" at a Canadian institution or in a country on its exemption list
    // (the Senate's 2026 revision still points to that list). Names as W2 writes them, plus common spellings.
    exemption: {
      countries: [
        "Canada", "Anguilla", "Antigua & Barbuda", "Australia", "Bahamas", "Barbados", "Belize", "Bermuda",
        "Botswana", "British Virgin Islands", "Cayman Islands", "Dominica", "Fiji", "Gambia", "Ghana",
        "Gibraltar", "Grenada", "Guyana", "Ireland (Republic of)", "Ireland", "Jamaica", "Kenya", "Lesotho",
        "Liberia", "Malawi", "Namibia", "New Zealand", "Nigeria", "Papua New Guinea", "St. Kitt's & Nevis",
        "St. Lucia", "St. Vincent & the Grenadines", "Seychelles", "Sierra Leone", "Singapore",
        "Solomon Islands", "Swaziland", "Eswatini", "Tanzania", "Tonga", "Trinidad & Tobago", "Turks & Caicos",
        "Uganda", "United Kingdom", "UK", "U.S.A.", "United States", "United States of America", "Zambia",
        "Zimbabwe",
      ],
      countriesIfTaughtInEnglish: ["Cameroon", "Malta", "Mauritius", "South Africa", "Vanuatu"],
      withinYears: 2,
    },
    tests: {
      // W6: "IELTS overall score of 6.5 ..., with no more than one band scores of 6.0, and no band score below 6.0"
      ielts: { enabled: true, minOverall: 6.5, minBand: 6.0, maxAtMin: 1 },
      // Tests taken before 21 Jan 2026 keep the old minimums (ETS). W1: "IBT-92 (a minimum of 23 in each band)"
      toefl: { enabled: true, minOverall: 92, minBand: 23, maxAtMin: null },
      // W6: "(or TOEFL of 4.5)", the new 1 to 6 scale. The Senate's 2026 English policy adds a writing score of
      // 4.0, which the settings cannot ask of one part alone.
      toefl_2026: { enabled: true, minOverall: 4.5, minBand: null, maxAtMin: null },
      duolingo: { enabled: true, minOverall: 120, minBand: null, maxAtMin: null }, // W3: "120 overall"
      pearson: { enabled: true, minOverall: 65, minBand: null, maxAtMin: null }, // W1: "Minimum Pearson: 65"
      tef: { enabled: false, minOverall: 4, minBand: null, maxAtMin: null },
      tcf: { enabled: false, minOverall: 4, minBand: null, maxAtMin: null },
      delf: { enabled: false, minOverall: 4, minBand: null, maxAtMin: null },
    },
  },
  letters: { minCount: 2 }, // W2: "two to three individuals, depending on your program"; no MAC page gives a number
  statement: { minWords: 0 },
  termStartMonth: { winter: 1, summer: 5, fall: 9 }, // default, confirm with the Academic Calendar
  sources: {
    documents: [
      TRANSCRIPTS,
      calendar(257, "Applicants are required to include a 'statement of interest' (maximum 2 pages)"),
      W1("Resume"),
      W2("You will be required to seek two to three individuals, depending on your program"),
    ],
    names: [NAME_CHECK],
    statement: [calendar(257, "Applicants are required to include a 'statement of interest' (maximum 2 pages) with their application that includes a description of a major technology project they have undertaken in the past 3 years.")],
    degree: [calendar(257, "a 4-year bachelor degree in Computer Science or related discipline")],
    average: [calendar(257, "with a minimum major average of 70% or an average of 77% or better in the last 2 years of study")],
    main_subject_grades: [W1("having 5 or more grades below 70% in computer science courses, will significantly decrease your chances for admission to this program.")],
    failed_courses: [W1("applicants with 2 or more backlogs in computer science core courses will not be admitted.")],
    english: [
      calendar(257, "International applicants to graduate programs in Computer Science must demonstrate English proficiency by meeting or exceeding an IELTS overall score of 6.5 (or equivalent), with no more than one band scores of 6.0, and no band score below 6.0 (or TOEFL of 4.5)."),
      W1("Minimum TOEFL: IBT-92 (a minimum of 23 in each band)"),
      W1("Minimum Pearson: 65"),
      W3("120 overall"), // the Duolingo minimum
      E1(), // why IBT-92 still applies to a TOEFL taken before 21 Jan 2026
      TEST_AGE,
      EXEMPTION,
    ],
    letters: [W2("You will be required to seek two to three individuals, depending on your program")],
  },
};

// The starting point for a new program: no document is asked for and nothing is assumed about the subject. An empty list or a 0 means "not checked", so the admin turns on
// and fills in only what the program asks for.
export const NEW_PROGRAM_CONFIG: ProgramConfig = {
  programName: "New program", // replaced by the name the admin types
  documents: {
    transcript: "off",
    degree_certificate: "off",
    statement: "off",
    english_test: "off",
    french_test: "off",
    reference_letter: "off",
    resume: "off",
    identity: "off",
  },
  degree: { minYears: 0, relatedFields: [], minLevel: null },
  average: { minPercent: 0, minGpa4: 0, lastYearsPercent: null, lastYears: 3 },
  mainSubject: { lowGradeBelow: 0, maxLowGrades: 0, codePrefixes: [], retakePolicy: "latest" },
  failedCourses: { maxAllowed: null },
  requiredSubjects: { minPercent: 0, maxMissing: 0, subjects: [] },
  languageTests: {
    maxAgeMonths: 24,
    validAtTermStart: false,
    exemption: { countries: [], countriesIfTaughtInEnglish: [], withinYears: 2 },
    tests: {
      ielts: { enabled: false, minOverall: 0, minBand: null, maxAtMin: null },
      toefl: { enabled: false, minOverall: 0, minBand: null, maxAtMin: null },
      toefl_2026: { enabled: false, minOverall: 0, minBand: null, maxAtMin: null },
      duolingo: { enabled: false, minOverall: 0, minBand: null, maxAtMin: null },
      pearson: { enabled: false, minOverall: 0, minBand: null, maxAtMin: null },
      tef: { enabled: false, minOverall: 1, minBand: null, maxAtMin: null },
      tcf: { enabled: false, minOverall: 1, minBand: null, maxAtMin: null },
      delf: { enabled: false, minOverall: 1, minBand: null, maxAtMin: null },
    },
  },
  letters: { minCount: 0 },
  statement: { minWords: 0 },
  termStartMonth: { winter: 1, summer: 5, fall: 9 },
  sources: {},
};
