import type { ProgramDefinition } from "./apply-programs.js";
import { NEW_PROGRAM_CONFIG, programConfigSchema, type ProgramConfig } from "./program-config.js";
import { SCIENCE_PROGRAMS } from "./uwindsor-science.js";
import { calendar, E1, EXEMPTION, GRADUATE_EXEMPTION, NAME_CHECK, TEST_AGE, TRANSCRIPTS, W1, W2, W3, W4, W5 } from "./uwindsor-sources.js";

// The University of Windsor programs, as they should be on the site. `npm run programs:apply` compares them
// with the saved programs and writes the differences. To add a program, add its settings here with a source
// for each value, and a test in src/rules/cs-programs.test.ts.
//
// The current Graduate Calendar, Spring 2027 (W6), is the reference. Where it is silent, the program's own page
// (W1 MAC, W4 the MSc, W5 the PhD) and the admission page for all graduate programs (W2) fill the gap.
// docs/programs.md lists the sources. A value no source states is marked "assumption".

const program = (name: string, set: (c: ProgramConfig) => void): ProgramConfig => {
  const c = structuredClone(NEW_PROGRAM_CONFIG);
  c.programName = name;
  set(c);
  return programConfigSchema.parse(c);
};

// The English rules for every Computer Science graduate program, and W2's rules for test age and exemption.
const graduateLanguageRules = (c: ProgramConfig) => {
  c.languageTests.maxAgeMonths = 24; // W2: "valid for 2 years from the date the test was taken"
  c.languageTests.validAtTermStart = true; // W2: "valid at the beginning of the term"
  c.languageTests.exemption = structuredClone(GRADUATE_EXEMPTION); // W2's list
  // W6: "IELTS overall score of 6.5 ..., with no more than one band scores of 6.0, and no band score below 6.0"
  c.languageTests.tests.ielts = { enabled: true, minOverall: 6.5, minBand: 6, maxAtMin: 1 };
  // W6: "(or TOEFL of 4.5 or equivalent)", the 1 to 6 scale. Tests taken before 21 Jan 2026 keep the old
  // minimums (ETS), which W4 and W5 give: "IBT-92 (a minimum of 23 in each band)".
  c.languageTests.tests.toefl_2026 = { enabled: true, minOverall: 4.5, minBand: null, maxAtMin: null };
  c.languageTests.tests.toefl = { enabled: true, minOverall: 92, minBand: 23, maxAtMin: null };
  c.languageTests.tests.pearson = { enabled: true, minOverall: 65, minBand: null, maxAtMin: null }; // W4, W5: "Minimum Pearson: 65"
  // W2 also accepts Duolingo, but no source gives a minimum for these programs, so it stays off.
};

// The Master of Applied Computing. Sources are listed in docs/programs.md: the Graduate Calendar, Spring 2027 (W6) first.
// Where it is silent: the Graduate Studies MAC page (W1), the admission page for all graduate programs (W2),
// the Future Students MAC page (W3). Values no source states are marked "default", to confirm with a reviewer.
export const MAC: ProgramConfig = {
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
    exemption: structuredClone(GRADUATE_EXEMPTION), // W2's list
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

export const MSC_CS: ProgramConfig = program("Master of Science in Computer Science (MSc)", (c) => {
  c.documents.transcript = "required"; // W6: "transcripts of all undergraduate and graduate work"
  c.documents.degree_certificate = "required"; // assumption, as for MAC: the degree is checked from it
  c.documents.statement = "required"; // W4: "MSc Study Plan/Research Statement Form"
  c.documents.english_test = "required"; // W6, unless exempt under W2
  c.documents.reference_letter = "required"; // W4: "Two academic referee assessments."
  c.documents.resume = "required"; // W4: "Resume or Curriculum Vitae."
  c.degree = { minYears: 4, relatedFields: ["computer science"], minLevel: null }; // W6: "minimum 4-year BSc (Honours) degree Computer science or equivalent"
  c.average = { minPercent: 70, minGpa4: 3.0, lastYearsPercent: null, lastYears: 3 }; // W6: "overall average of at least 70%". GPA: assumption, as for MAC
  // W6: the core courses "include Design and Analysis of Algorithms , Operating Systems, Database Systems,
  // Principles of Programming Languages, and Discrete Mathematics". An applicant lacking one "may be admitted
  // with course conditions", so any missing subject is flagged for the reviewer, not counted as a fail.
  c.requiredSubjects = {
    minPercent: 50, // assumption: a pass. W6 states no grade
    maxMissing: 0,
    subjects: [
      { id: "algorithms", label: "Design and Analysis of Algorithms", keywords: ["algorithm"] },
      { id: "operating_systems", label: "Operating Systems", keywords: ["operating system"] },
      { id: "databases", label: "Database Systems", keywords: ["database"] },
      { id: "programming_languages", label: "Principles of Programming Languages", keywords: ["programming language"] },
      { id: "discrete", label: "Discrete Mathematics", keywords: ["discrete"] },
    ],
  };
  graduateLanguageRules(c);
  c.letters.minCount = 2; // W4
  c.sources = {
    documents: [TRANSCRIPTS, W4("MSc Study Plan/Research Statement Form"), W4("Resume or Curriculum Vitae."), W4("Two academic referee assessments.")],
    names: [NAME_CHECK],
    statement: [W4("MSc Study Plan/Research Statement Form")],
    degree: [calendar(259, "A student with minimum 4-year BSc (Honours) degree Computer science or equivalent may be admitted to the program leading to a Master's degree")],
    average: [calendar(259, "Applicants must have an overall average of at least 70% or equivalent.")],
    required_subjects: [calendar(259, "Their academic preparation should include the core courses or their equivalent that are part of the BSc Honours program of the School of Computer Science. These include Design and Analysis of Algorithms , Operating Systems, Database Systems, Principles of Programming Languages, and Discrete Mathematics.")],
    english: [
      calendar(257, "International applicants to graduate programs in Computer Science must demonstrate English proficiency by meeting or exceeding an IELTS overall score of 6.5 (or equivalent), with no more than one band scores of 6.0, and no band score below 6.0 (or TOEFL of 4.5)."),
      W4("IBT-92 (a minimum of 23 in each band)"),
      W4("Minimum Pearson: 65"),
      E1(),
      TEST_AGE,
      EXEMPTION,
    ],
    letters: [W4("Two academic referee assessments.")],
  };
});

export const PHD_CS: ProgramConfig = program("PhD in Computer Science", (c) => {
  c.documents.transcript = "required"; // W6
  c.documents.degree_certificate = "required"; // assumption: the master's degree is checked from it
  c.documents.statement = "required"; // W5: "PhD Research Statement Form"
  c.documents.english_test = "required"; // W6, unless exempt under W2
  c.documents.reference_letter = "required"; // W5: "Three academic referee assessments."
  c.documents.resume = "required"; // W5: "Resume or Curriculum Vitae which includes a list of publications"
  // W6: "applicants must have completed a master's degree in computer science or a closely related field".
  // The PhD rules allow "in exceptional cases, a four-year Bachelor's degree", and other fields are "at the
  // discretion of the Admissions Committee": both show as a flag for the reviewer. A master's has no stated length.
  c.degree = { minYears: 0, relatedFields: ["computer science"], minLevel: "master" };
  // W6 (PhD rules): "with a minimum average of 77% (or equivalent)"; W2 agrees. W6 pairs 77% with B+; 3.3 for
  // a B+ is an assumption to confirm.
  c.average = { minPercent: 77, minGpa4: 3.3, lastYearsPercent: null, lastYears: 3 };
  graduateLanguageRules(c);
  c.letters.minCount = 3; // W5
  c.sources = {
    documents: [TRANSCRIPTS, W5("PhD Research Statement Form"), W5("Resume or Curriculum Vitae which includes a list of publications, if any."), W5("Three academic referee assessments.")],
    names: [NAME_CHECK],
    statement: [W5("PhD Research Statement Form")],
    degree: [
      calendar(262, "applicants must have completed a master's degree in computer science or a closely related field."),
      calendar(11, "must have either a Master's degree or, in exceptional cases, a four-year Bachelor's degree, or the equivalent"),
    ],
    average: [calendar(11, "with a minimum average of 77% (or equivalent).")],
    english: [
      calendar(263, "must demonstrate English proficiency by meeting or exceeding an IELTS overall score of 6.5 (or equivalent), with no more than one band scores of 6.0, and no band score below 6.0 (or TOEFL of 4.5 or equivalent)."),
      W5("IBT-92 (a minimum of 23 in each band)"),
      W5("Minimum Pearson: 65"),
      E1(),
      TEST_AGE,
      EXEMPTION,
    ],
    letters: [W5("Three academic referee assessments.")],
  };
});

export const UWINDSOR_PROGRAMS: ProgramDefinition[] = [
  { config: MAC },
  // Sophea first added this program as "Master of Computer Science (MSc)"; it is updated under its calendar name.
  { config: MSC_CS, previousNames: ["Master of Computer Science (MSc)"] },
  { config: PHD_CS },
  ...SCIENCE_PROGRAMS, // Faculty of Science: see uwindsor-science.ts
];
