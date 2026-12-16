import type { ProgramDefinition } from "./apply-programs.js";
import { NEW_PROGRAM_CONFIG, programConfigSchema, type Source } from "./program-config.js";
import { EXEMPTION, GRADUATE_EXEMPTION, NAME_CHECK, TEST_AGE, W2 } from "./uwindsor-sources.js";

// Faculty of Science graduate programs at the University of Windsor, from each program's Graduate Studies page and
// the admission page for all graduate programs (W2), read 16 Dec 2026. The Graduate Calendar was not available that
// day (its file returned "not found"), so no value here is checked against it. Where a page states nothing, the
// value is marked "assumption" and should be confirmed with the department.
//
// Earth Sciences is not listed: its page says admission is suspended from Fall 2026.

const page = (label: string, id: number, slug: string) => (quote: string): Source => ({
  label: `Graduate Studies: ${label}`,
  url: `https://www.uwindsor.ca/graduate-studies/${id}/${slug}`,
  quote,
});

const BIO = page("Biological Sciences", 309, "biological-sciences");
const CHEM = page("Chemistry and Biochemistry", 311, "chemistry-and-biochemistry");
const PHYS = page("Physics", 339, "physics");
const MATH = page("Mathematics and Statistics", 334, "mathematics-and-statistics");
const ENV = page("Environmental Science", 325, "environmental-science");

interface Spec {
  name: string;
  level: "msc" | "phd";
  fields: string[]; // the degree fields accepted. Ours: the pages state none
  page: (quote: string) => Source;
  statement: "required" | "off";
  statementSource?: string;
  letters: number;
  lettersSource: string | null; // the page's words when it gives a number
  minPercent?: number;
  averageSource?: string;
  previousNames?: string[];
}

function science(s: Spec): ProgramDefinition {
  const c = structuredClone(NEW_PROGRAM_CONFIG);
  c.programName = s.name;
  const phd = s.level === "phd";
  c.documents.transcript = "required"; // W2: unofficial transcripts at application
  c.documents.degree_certificate = "required"; // assumption, as for Computer Science: the degree is checked from it
  c.documents.statement = s.statement;
  c.documents.english_test = "required"; // unless exempt under W2
  c.documents.reference_letter = "required";
  c.documents.resume = "required"; // W2: a CV is required for every graduate program
  // The pages state no degree. Assumption: a master's takes a four-year bachelor's in the field, a PhD a master's.
  c.degree = phd ? { minYears: 0, relatedFields: s.fields, minLevel: "master" } : { minYears: 4, relatedFields: s.fields, minLevel: null };
  const minPercent = s.minPercent ?? (phd ? 77 : 70); // W2: "Masters programs: minimum 70%", "Ph.D. programs: minimum 77%"
  c.average = { minPercent, minGpa4: phd ? 3.3 : 3.0, lastYearsPercent: null, lastYears: 3 }; // GPA: assumption
  c.languageTests.maxAgeMonths = 24; // W2
  c.languageTests.validAtTermStart = true; // W2
  c.languageTests.exemption = structuredClone(GRADUATE_EXEMPTION); // W2's list
  c.languageTests.tests.ielts = { enabled: true, minOverall: 6.5, minBand: null, maxAtMin: null };
  c.languageTests.tests.toefl = { enabled: true, minOverall: 83, minBand: null, maxAtMin: null }; // the page: "Minimum TOEFL: IBT-83"
  c.languageTests.tests.pearson = { enabled: true, minOverall: 65, minBand: null, maxAtMin: null };
  // No page gives a minimum for the 1 to 6 TOEFL scale or for Duolingo, so both stay off.
  c.letters.minCount = s.letters;
  c.sources = {
    documents: [
      W2("Unofficial transcripts, including the grading scale or transcript legend"),
      ...(s.statementSource ? [s.page(s.statementSource)] : []),
    ],
    names: [NAME_CHECK],
    average: [W2(phd ? "Ph.D. programs: minimum 77%" : "Masters programs: minimum 70%"), ...(s.averageSource ? [s.page(s.averageSource)] : [])],
    english: [
      s.page("Minimum TOEFL: IBT-83"),
      s.page("Minimum IELTS: 6.5"),
      s.page("Minimum Pearson: 65"),
      TEST_AGE,
      EXEMPTION,
    ],
    letters: [s.lettersSource ? s.page(s.lettersSource) : W2("You will be required to seek two to three individuals, depending on your program")],
  };
  if (s.statement === "off") delete c.sources.statement;
  else c.sources.statement = [s.page(s.statementSource!)];
  return { config: programConfigSchema.parse(c), previousNames: s.previousNames };
}

export const SCIENCE_PROGRAMS: ProgramDefinition[] = [
  science({
    name: "Master of Science in Biological Sciences (MSc)", level: "msc", page: BIO,
    fields: ["biology", "biological sciences", "biochemistry", "biomedical", "microbiology", "zoology", "genetics"],
    statement: "required", statementSource: "Statement of Research Interest Form",
    letters: 2, lettersSource: null, // assumption: the page gives no number, W2 says two to three
  }),
  science({
    name: "PhD in Biological Sciences", level: "phd", page: BIO,
    fields: ["biology", "biological sciences", "biochemistry", "biomedical", "microbiology", "zoology", "genetics"],
    statement: "required", statementSource: "Statement of Research Interest Form",
    letters: 3, lettersSource: null,
  }),
  science({
    name: "Master of Science in Chemistry and Biochemistry (MSc)", level: "msc", page: CHEM,
    fields: ["chemistry", "biochemistry", "chemical"],
    statement: "off", letters: 2, lettersSource: null,
  }),
  science({
    name: "PhD in Chemistry and Biochemistry", level: "phd", page: CHEM,
    fields: ["chemistry", "biochemistry", "chemical"],
    statement: "off", letters: 3, lettersSource: null,
  }),
  science({
    name: "Master of Science in Physics (MSc)", level: "msc", page: PHYS,
    fields: ["physics", "engineering physics", "applied physics"],
    statement: "off", letters: 2, lettersSource: null,
    minPercent: 75, averageSource: "Minimum Cumulative Grade Point Average (CGPA) of 75%", // measured over the last 2 years of full-time study
  }),
  science({
    name: "PhD in Physics", level: "phd", page: PHYS,
    fields: ["physics", "engineering physics", "applied physics"],
    statement: "off", letters: 3, lettersSource: null,
    averageSource: "Minimum CGPA of 77%",
  }),
  science({
    name: "Master of Science in Mathematics and Statistics (MSc)", level: "msc", page: MATH,
    fields: ["mathematics", "statistics", "actuarial", "applied mathematics"],
    statement: "required", statementSource: "Research Interest Statement Form",
    letters: 2, lettersSource: null,
  }),
  science({
    name: "PhD in Mathematics and Statistics", level: "phd", page: MATH,
    fields: ["mathematics", "statistics", "actuarial", "applied mathematics"],
    statement: "required", statementSource: "Research Interest Statement Form",
    letters: 3, lettersSource: null,
  }),
  science({
    name: "Master of Science in Environmental Science (MSc)", level: "msc", page: ENV,
    fields: ["environmental", "biology", "chemistry", "earth sciences", "geology", "geography", "physics"],
    statement: "required", statementSource: "Statement of Research Interest (500 words)",
    letters: 2, lettersSource: "Two references are required for the M.Sc.",
  }),
  science({
    name: "PhD in Environmental Science", level: "phd", page: ENV,
    fields: ["environmental", "biology", "chemistry", "earth sciences", "geology", "geography", "physics"],
    statement: "required", statementSource: "Statement of Research Interest (500 words)",
    letters: 3, lettersSource: "Three references are required for the Ph.D.",
  }),
];
