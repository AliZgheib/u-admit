import type { ProgramDefinition } from "./apply-programs.js";
import { DEFAULT_CONFIG, NEW_PROGRAM_CONFIG, programConfigSchema, type ProgramConfig } from "./program-config.js";
import { calendar, E1, EXEMPTION, NAME_CHECK, TEST_AGE, TRANSCRIPTS, W4, W5 } from "./uwindsor-sources.js";

// The University of Windsor programs, as they should be on the site. `npm run programs:apply` compares them
// with the saved programs and writes the differences. To add a program, add its settings here with a source
// for each value, and a test in src/rules/cs-programs.test.ts.
//
// The Graduate Calendar, Winter 2027 (W6) is the reference. Where it is silent, the program's own page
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
  c.languageTests.exemption = structuredClone(DEFAULT_CONFIG.languageTests.exemption); // W2's list, as entered for MAC
  // W6: "IELTS overall score of 6.5 ..., with no more than one band scores of 6.0, and no band score below 6.0"
  c.languageTests.tests.ielts = { enabled: true, minOverall: 6.5, minBand: 6, maxAtMin: 1 };
  // W6: "(or TOEFL of 4.5 or equivalent)", the 1 to 6 scale. Tests taken before 21 Jan 2026 keep the old
  // minimums (ETS), which W4 and W5 give: "IBT-92 (a minimum of 23 in each band)".
  c.languageTests.tests.toefl_2026 = { enabled: true, minOverall: 4.5, minBand: null, maxAtMin: null };
  c.languageTests.tests.toefl = { enabled: true, minOverall: 92, minBand: 23, maxAtMin: null };
  c.languageTests.tests.pearson = { enabled: true, minOverall: 65, minBand: null, maxAtMin: null }; // W4, W5: "Minimum Pearson: 65"
  // W2 also accepts Duolingo, but no source gives a minimum for these programs, so it stays off.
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
  { config: DEFAULT_CONFIG }, // the Master of Applied Computing
  // Sophea first added this program as "Master of Computer Science (MSc)"; it is updated under its calendar name.
  { config: MSC_CS, previousNames: ["Master of Computer Science (MSc)"] },
  { config: PHD_CS },
];
