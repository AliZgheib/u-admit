import {
  DOC_LABELS,
  DOC_TYPES,
  type DocType,
  type Language,
  type ProgramConfig,
  CEFR_LEVELS,
  TEST_INFO,
} from "../config/program-config.js";
import { parseIntake } from "./intake.js";
import type { Course, EnglishResult, Evaluation, Facts, RuleResult, Status } from "./types.js";

const lc = (s: string) => s.toLowerCase();
const TEST_NAME = { ielts: "IELTS", toefl: "TOEFL", toefl_2026: "TOEFL (1 to 6)", duolingo: "Duolingo", pearson: "Pearson", tef: "TEF Canada", tcf: "TCF Canada", delf: "DELF/DALF" } as const;
// TOEFL iBT reports use the 1 to 6 scale for tests taken from this date, and the 0 to 120 scale before it (ETS).
const TOEFL_NEW_SCALE_FROM = "2026-01-21";
// A CEFR test stores its level as a position (B2 = 4). Everything shown to a reviewer uses the level's name.
const fmt = (test: EnglishResult["test"], n: number) => (TEST_INFO[test].cefr ? (CEFR_LEVELS[n - 1] ?? String(n)) : String(n));
const LANGUAGE_LABEL = { english: "English proficiency", french: "French proficiency" } as const;
const monthsBetween = (from: Date, to: Date) =>
  (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) - (to.getDate() < from.getDate() ? 1 : 0);

function result(r: Omit<RuleResult, "notes" | "required"> & { notes?: string[]; required?: boolean }): RuleResult {
  return { notes: [], required: true, ...r };
}

// ---------- documents ----------
function documentRules(cfg: ProgramConfig, facts: Facts, englishExempt: boolean): RuleResult[] {
  const out: RuleResult[] = [];
  for (const t of DOC_TYPES as readonly DocType[]) {
    // An applicant exempt from the English test does not need to send one.
    const req = t === "english_test" && englishExempt && cfg.documents[t] === "required" ? "optional" : cfg.documents[t];
    if (req === "off") continue;
    const present = facts.documents.includes(t);
    if (!present && req === "optional") continue;
    out.push(
      result({
        id: `doc_${t}`,
        label: DOC_LABELS[t],
        rule: req === "required" ? "Required" : "Optional",
        required: req === "required",
        status: present ? "met" : "missing",
        value: present ? "received" : "not received",
      }),
    );
  }
  return out;
}

// ---------- name on the documents ----------
function namesRule(facts: Facts): RuleResult[] {
  const names = facts.documentNames ?? [];
  if (!names.length) return [];
  const bad = names.filter((n) => n.status === "mismatch");
  const unknown = names.filter((n) => n.status === "unknown");
  const line = (n: (typeof names)[number]) => `${DOC_LABELS[n.type]} (${n.filename}): ${n.holderName ?? "no name found"}`;
  const base = { id: "names", label: "Name on documents", rule: "The name on each document matches the applicant" };
  if (bad.length) return [result({ ...base, status: "concern", value: `${bad.length} of ${names.length} show a different name`, notes: bad.map(line) })];
  if (unknown.length) return [result({ ...base, status: "unclear", value: `${unknown.length} of ${names.length} show no readable name`, notes: unknown.map(line) })];
  return [result({ ...base, status: "met", value: `Matches on ${names.length} document${names.length === 1 ? "" : "s"}` })];
}

// ---------- degree ----------
const LEVEL_RANK = { bachelor: 1, master: 2, doctorate: 3 } as const;
const LEVEL_NAME = { bachelor: "bachelor's", master: "master's", doctorate: "doctorate" } as const;

function degreeRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  // No accepted fields listed means any field is fine. A minimum length of 0 means no length is required.
  // No minimum level means any level is fine.
  const anyField = cfg.degree.relatedFields.length === 0;
  const needsYears = cfg.degree.minYears > 0;
  const minLevel = cfg.degree.minLevel;
  const noun = `${needsYears ? `${cfg.degree.minYears}-year ` : ""}${minLevel ? `${LEVEL_NAME[minLevel]} ` : ""}degree`;
  const rule = `${noun[0].toUpperCase()}${noun.slice(1)}${anyField ? "" : " in a related field"}`;
  const d = facts.degree;
  if (!d) return result({ id: "degree", label: "Degree", rule, status: "missing", value: "no degree information" });
  const notes: string[] = [];
  const years = d.programYears;
  const related = anyField || cfg.degree.relatedFields.some((f) => lc(d.field).includes(lc(f)));
  if (!related) notes.push(`Field "${d.field}" is not in the list of related fields.`);
  if (needsYears) {
    if (years === undefined) notes.push("The document does not state the program length. Enter it if you can confirm it.");
    else if (years < cfg.degree.minYears) notes.push(`Counted as ${years} years, below the ${cfg.degree.minYears} required.`);
  }
  const levelKnown = !minLevel || d.level !== undefined;
  const levelOk = !minLevel || (d.level !== undefined && LEVEL_RANK[d.level] >= LEVEL_RANK[minLevel]);
  if (!levelKnown) notes.push("The degree level is not entered. Enter it if the degree name shows it.");
  else if (!levelOk) notes.push(`A ${LEVEL_NAME[d.level!]} degree; the program asks for a ${LEVEL_NAME[minLevel!]}.`);
  const lengthOk = !needsYears || (years !== undefined && years >= cfg.degree.minYears);
  const ok = related && lengthOk && levelOk;
  // Something the documents do not state (length, level) is unknown, not a failure, unless something stated falls short.
  const short = !related || (needsYears && years !== undefined && years < cfg.degree.minYears) || (levelKnown && !levelOk);
  return result({
    id: "degree",
    label: "Degree",
    rule,
    status: ok ? "met" : short ? "concern" : "unclear",
    value: `${lc(d.title).includes(lc(d.field)) ? d.title : `${d.title}, ${d.field}`}, ${years === undefined ? "length not stated" : `${years} years`}`,
    notes,
  });
}

// ---------- average ----------
// FR-04: when the transcript states no overall average, and staff typed no average over the final years, they
// are computed from the course grades. The method (agreed 14 Dec, docs/programs.md): every graded attempt with a
// percentage, retakes counted as the program's retake setting says, weighted by credits when every counted course
// shows them, rounded to one decimal place. The rounded value is the one compared, as the reviewer sees it.
interface Computed {
  value: number;
  note: string;
}

const RETAKES = { latest: "the latest attempt at a retaken course counts", best: "the best attempt at a retaken course counts", all: "every attempt counts" } as const;

function averageOf(counted: Course[], what: string, policy: ProgramConfig["mainSubject"]["retakePolicy"], leftOut: number): Computed | null {
  if (!counted.length) return null;
  const credits = counted.reduce((sum, c) => sum + (c.credits ?? 0), 0);
  const weighted = counted.every((c) => c.credits !== undefined) && credits > 0;
  const total = counted.reduce((sum, c) => sum + (c.percent ?? 0) * (weighted ? c.credits! : 1), 0);
  const value = Math.round((total / (weighted ? credits : counted.length) + Number.EPSILON) * 10) / 10;
  const how = weighted ? "weighted by credits" : "not weighted, as not every course shows its credits";
  const skipped = leftOut ? ` ${leftOut} course${leftOut === 1 ? "" : "s"} graded without a percentage ${leftOut === 1 ? "is" : "are"} left out.` : "";
  return { value, note: `Computed from ${counted.length} course grade${counted.length === 1 ? "" : "s"}${what}, ${how}; ${RETAKES[policy]}.${skipped}` };
}

// Graded courses that show no percentage (a letter or a GPA only) cannot be averaged.
const ungraded = (courses: Course[]) => courses.filter((c) => c.percent === null && (c.status === "completed" || c.status === "failed")).length;

function computedOverall(courses: Course[], policy: ProgramConfig["mainSubject"]["retakePolicy"]): Computed | null {
  const c = averageOf(pickAttempts(courses, policy), "", policy, ungraded(courses));
  return c && { ...c, note: `${c.note} The transcript states no overall average.` };
}

// The final years are the last ones the transcript shows, by each course's year of study. Without a year on every
// counted course they cannot be told apart, so nothing is computed.
function computedLastYears(courses: Course[], policy: ProgramConfig["mainSubject"]["retakePolicy"], years: number): Computed | null {
  const counted = pickAttempts(courses, policy);
  if (!counted.length || counted.some((c) => c.year === undefined)) return null;
  const last = Math.max(...counted.map((c) => c.year!));
  const first = Math.max(1, last - years + 1);
  const span = first === last ? `year ${last}` : `years ${first} to ${last}`;
  return averageOf(counted.filter((c) => c.year! >= first), ` in ${span}`, policy, 0);
}

function averageRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const courses = facts.transcript?.courses ?? [];
  const policy = cfg.mainSubject.retakePolicy;
  const computed = facts.transcript?.average ? null : computedOverall(courses, policy);
  const avg = facts.transcript?.average ?? (computed ? { value: computed.value, scale: "percent" as const } : undefined);
  const alt = cfg.average.lastYearsPercent;
  // What staff typed wins over what the courses give.
  const typedLastN = facts.transcript?.lastYearsAverage;
  const computedLastN = alt !== null && typedLastN === undefined ? computedLastYears(courses, policy, cfg.average.lastYears) : null;
  const lastN = typedLastN ?? computedLastN?.value;
  const span = cfg.average.lastYears === 1 ? "the last year" : `the last ${cfg.average.lastYears} years`;
  const main = avg?.scale === "gpa4"
    ? `GPA of at least ${cfg.average.minGpa4} out of 4.0 (the program's equivalent of ${cfg.average.minPercent}%)`
    : `Average of at least ${cfg.average.minPercent}%`;
  const base = { id: "average", label: "Academic average", rule: alt === null ? main : `${main}, or at least ${alt}% over ${span}` };
  // The second route: strong final years can make up for a lower overall average.
  const byLastN = alt !== null && lastN !== undefined && lastN >= alt;
  const lastText = lastN === undefined ? `${span} not entered` : `${lastN}% over ${span}${computedLastN ? " (computed)" : ""}`;
  const overallNotes = computed ? [computed.note] : [];
  const lastNotes = computedLastN ? [computedLastN.note] : [];
  if (!avg) {
    return byLastN
      ? result({ ...base, status: "met", value: lastText, notes: lastNotes })
      : result({ ...base, status: "missing", value: "no average found" });
  }
  const value = avg.scale === "percent" ? `${avg.value}%${computed ? " (computed)" : ""}` : `GPA ${avg.value} of 4.0`;
  const overallMet = avg.scale === "percent" ? avg.value >= cfg.average.minPercent : avg.value >= cfg.average.minGpa4;
  if (overallMet) return result({ ...base, status: "met", value, notes: overallNotes });
  if (alt === null) return result({ ...base, status: "concern", value, notes: overallNotes });
  if (byLastN) return result({ ...base, status: "met", value: `${value}; ${lastText}`, notes: [`Met through ${span} (at least ${alt}%).`, ...overallNotes, ...lastNotes] });
  if (lastN === undefined) {
    const years = pickAttempts(courses, policy).some((c) => c.year === undefined) ? [`UAdmit computes it when each course has its year of study.`] : [];
    return result({ ...base, status: "unclear", value: `${value}; ${lastText}`, notes: [`The overall average is below the minimum. Enter the average over ${span} to check the ${alt}% route.`, ...years, ...overallNotes] });
  }
  return result({ ...base, status: "concern", value: `${value}; ${lastText}`, notes: [`Below ${alt}% over ${span} too.`, ...overallNotes, ...lastNotes] });
}

// ---------- course attempts ----------
function pickAttempts(courses: Course[], policy: "latest" | "best" | "all"): Course[] {
  const graded = courses.filter((c) => c.percent !== null && (c.status === "completed" || c.status === "failed"));
  if (policy === "all") return graded;
  const byCode = new Map<string, Course[]>();
  for (const c of graded) byCode.set(c.code, [...(byCode.get(c.code) ?? []), c]);
  return [...byCode.values()].map((attempts) =>
    policy === "latest"
      ? attempts[attempts.length - 1] // courses are listed in transcript order
      : attempts.reduce((a, b) => ((b.percent ?? 0) > (a.percent ?? 0) ? b : a)),
  );
}

function mainSubjectGradesRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const g = cfg.mainSubject;
  const rule = `At most ${g.maxLowGrades} grades below ${g.lowGradeBelow}% in the main subject (${g.retakePolicy} attempt counts)`;
  const courses = facts.transcript?.courses;
  if (!courses) return result({ id: "main_subject_grades", label: "Main subject grades", rule, status: "missing", value: "no courses found" });
  const prefixes = g.codePrefixes.map(lc);
  const cs = courses.filter((c) => prefixes.some((p) => lc(c.code).startsWith(p)));
  const counted = pickAttempts(cs, g.retakePolicy);
  if (!counted.length) return result({ id: "main_subject_grades", label: "Main subject grades", rule, status: "missing", value: "no grades found in the main subject" });
  const below = counted.filter((c) => (c.percent ?? 0) < g.lowGradeBelow);
  return result({
    id: "main_subject_grades",
    label: "Main subject grades",
    rule,
    status: below.length <= g.maxLowGrades ? "met" : "concern",
    value: `${below.length} of ${counted.length} below ${g.lowGradeBelow}%`,
    notes: below.map((c) => `${c.code} ${c.title}: ${c.percent}%`),
  });
}

// ---------- failed courses ----------
// A backlog is a failed course that was not passed later. The page says "computer science core
// courses" without saying which are core, so every main-subject course counts and the reviewer confirms.
function failedCoursesRule(cfg: ProgramConfig, facts: Facts): RuleResult[] {
  const max = cfg.failedCourses.maxAllowed;
  if (max === null) return [];
  const rule = `At most ${max} failed main-subject course${max === 1 ? "" : "s"} not passed later`;
  const courses = facts.transcript?.courses;
  if (!courses) return [result({ id: "failed_courses", label: "Backlogs", rule, status: "missing", value: "no courses found" })];
  const prefixes = cfg.mainSubject.codePrefixes.map(lc);
  // The last graded attempt of each course decides. Withdrawn or in-progress attempts do not clear a fail.
  const last = new Map<string, Course>();
  for (const c of courses) {
    if ((c.status === "completed" || c.status === "failed") && prefixes.some((p) => lc(c.code).startsWith(p))) last.set(c.code, c);
  }
  // No graded main-subject course to look at is not the same as none failed.
  if (!last.size) return [result({ id: "failed_courses", label: "Backlogs", rule, status: "missing", value: "no grades found in the main subject" })];
  const failed = [...last.values()].filter((c) => c.status === "failed");
  return [result({
    id: "failed_courses",
    label: "Backlogs",
    rule,
    status: failed.length <= max ? "met" : "concern",
    value: `${failed.length} not passed later`,
    notes: failed.map((c) => `${c.code} ${c.title}${c.percent === null ? "" : `: ${c.percent}%`}`),
  })];
}

// ---------- core courses ----------
function requiredSubjectsRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const c = cfg.requiredSubjects;
  const rule = `Required subjects with at least ${c.minPercent}%, at most ${c.maxMissing} not taken`;
  const courses = facts.transcript?.courses;
  if (!courses) return result({ id: "required_subjects", label: "Required subjects", rule, status: "missing", value: "no courses found" });
  const graded = pickAttempts(courses, "latest");
  const missing: string[] = [];
  const low: string[] = [];
  let found = 0;
  for (const cat of c.subjects) {
    const hit = [...graded].reverse().find((x) => cat.keywords.some((k) => lc(x.title).includes(lc(k))));
    if (!hit) {
      missing.push(cat.label);
      continue;
    }
    found++;
    if ((hit.percent ?? 0) < c.minPercent) low.push(`${cat.label}: ${hit.percent}%`);
  }
  const ok = missing.length <= c.maxMissing && low.length === 0;
  const notes = [
    ...(missing.length ? [`Not found: ${missing.join(", ")}`] : []),
    ...low.map((l) => `Below minimum: ${l}`),
  ];
  return result({
    id: "required_subjects",
    label: "Required subjects",
    rule,
    status: ok ? "met" : "concern",
    value: `${found} of ${c.subjects.length} found`,
    notes,
  });
}

// ---------- english exemption ----------
// No test is needed after a degree completed within the last few years at an institution in a listed
// country. Some countries count only if the degree was taught in English, which the reviewer confirms.
type Exemption = { status: "exempt" | "confirm_language" | "no_date" | "too_old"; text: string } | null;
const countryKey = (s: string) => lc(s).replace(/&/g, " and ").replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();

function englishExemption(cfg: ProgramConfig, facts: Facts, asOf: Date): Exemption {
  const ex = cfg.languageTests.exemption;
  const d = facts.degree;
  if (!d?.country) return null;
  const key = countryKey(d.country);
  const listed = ex.countries.some((c) => countryKey(c) === key);
  const ifEnglish = ex.countriesIfTaughtInEnglish.some((c) => countryKey(c) === key);
  if (!listed && !ifEnglish) return null;
  if (!d.awardedOn) return { status: "no_date", text: `A degree from ${d.country} may replace the test. Enter the date it was awarded.` };
  if (monthsBetween(new Date(d.awardedOn), asOf) > ex.withinYears * 12) {
    return { status: "too_old", text: `The degree from ${d.country} was awarded ${d.awardedOn}, more than ${ex.withinYears} years ago, so a test is needed.` };
  }
  if (!listed) return { status: "confirm_language", text: `The degree from ${d.country} (${d.awardedOn}) replaces the test only if it was taught in English. Confirm.` };
  return { status: "exempt", text: `degree from ${d.country}, awarded ${d.awardedOn}` };
}

// ---------- language tests ----------
// One rule per language, each driven by its own document setting (English test, French test). Only the
// results of that language are looked at, so a French result never counts toward the English rule.
function languageRule(cfg: ProgramConfig, facts: Facts, asOf: Date, ex: Exemption, lang: Language): RuleResult {
  const id = lang;
  const label = LANGUAGE_LABEL[lang];
  const results = facts.english.filter((r) => TEST_INFO[r.test].language === lang);
  // A test counts only if it is switched on.
  const accepted = (t: keyof typeof cfg.languageTests.tests) => cfg.languageTests.tests[t].enabled;
  const enabled = (Object.keys(cfg.languageTests.tests) as (keyof typeof cfg.languageTests.tests)[]).filter((t) => TEST_INFO[t].language === lang && accepted(t));
  const exempts = !!ex && cfg.languageTests.exemption.countries.length + cfg.languageTests.exemption.countriesIfTaughtInEnglish.length > 0;
  const rule = enabled
    .map((t) => {
      const s = cfg.languageTests.tests[t];
      return `${TEST_NAME[t]} ${fmt(t, s.minOverall)}`;
    })
    .join(" or ") +
    (cfg.languageTests.validAtTermStart ? ", still valid when the term starts" : "") +
    (exempts ? `; no test after a degree from a listed country in the last ${cfg.languageTests.exemption.withinYears} years` : "");
  if (ex?.status === "exempt") return result({ id, label, rule, status: "met", value: `No test needed: ${ex.text}` });
  // A listed country with no date, or one that needs the language confirmed, is for the reviewer to settle.
  const pending = ex && ex.status !== "too_old" ? ex.text : null;
  if (!results.length) {
    return result({ id, label, rule, status: pending ? "unclear" : "missing", value: "no test result", notes: ex ? [ex.text] : [] });
  }
  // A result must still be valid on the first day of the applicant's term, not only today.
  const intake = parseIntake(facts.intake);
  const termStart = cfg.languageTests.validAtTermStart && intake
    ? new Date(intake.year, cfg.termStartMonth[intake.term.toLowerCase() as keyof ProgramConfig["termStartMonth"]] - 1, 1)
    : null;
  const notes: string[] = [];
  let met: EnglishResult | undefined;
  let safePass = false; // a passing result that never expires, so the term start does not matter
  for (const r of results) {
    const s = cfg.languageTests.tests[r.test];
    if (!accepted(r.test)) {
      notes.push(`${TEST_NAME[r.test]} is not an accepted test.`);
      continue;
    }
    // A TOEFL score on the wrong scale for its date cannot be compared with that scale's minimum.
    const wrongScale = r.testDate !== "" && (r.test === "toefl" ? r.testDate >= TOEFL_NEW_SCALE_FROM : r.test === "toefl_2026" && r.testDate < TOEFL_NEW_SCALE_FROM);
    if (wrongScale) {
      const right = r.test === "toefl" ? "toefl_2026" : "toefl";
      notes.push(`A TOEFL taken on ${r.testDate} is reported on the ${right === "toefl" ? "0 to 120" : "1 to 6"} scale. Enter it as ${TEST_INFO[right].label}.`);
      continue;
    }
    // A diploma such as DELF or DALF never expires, so its date is not checked.
    const limit = cfg.languageTests.maxAgeMonths;
    const age = monthsBetween(new Date(r.testDate), termStart ?? asOf);
    if (!TEST_INFO[r.test].neverExpires && age > limit) {
      notes.push(termStart
        ? `${TEST_NAME[r.test]} from ${r.testDate} will be older than ${limit} months when ${facts.intake} starts.`
        : `${TEST_NAME[r.test]} from ${r.testDate} is older than ${limit} months.`);
      continue;
    }
    if (r.overall < s.minOverall) {
      notes.push(`${TEST_NAME[r.test]} overall ${fmt(r.test, r.overall)} is below ${fmt(r.test, s.minOverall)}.`);
      continue;
    }
    if (s.minBand !== null && r.bands) {
      const parts = Object.entries(r.bands);
      const bad = parts.filter(([, v]) => v < s.minBand!);
      if (bad.length) {
        notes.push(`${TEST_NAME[r.test]} ${bad.map(([k, v]) => `${k} ${fmt(r.test, v)}`).join(", ")} below ${fmt(r.test, s.minBand)}.`);
        continue;
      }
      // Some programs allow only a few parts at the lowest score, such as one IELTS band at 6.0.
      const atMin = parts.filter(([, v]) => v === s.minBand);
      if (s.maxAtMin !== null && atMin.length > s.maxAtMin) {
        notes.push(`${TEST_NAME[r.test]} has ${atMin.length} parts at ${fmt(r.test, s.minBand)} (${atMin.map(([k]) => k).join(", ")}); at most ${s.maxAtMin} allowed.`);
        continue;
      }
    }
    met = met ?? r;
    if (TEST_INFO[r.test].neverExpires) safePass = true;
  }
  const value = results.map((r) => `${TEST_NAME[r.test]} ${fmt(r.test, r.overall)}`).join(", ");
  // Passing today is not enough when the program checks the term start and the intake is unknown.
  if (met && cfg.languageTests.validAtTermStart && !termStart && !safePass) {
    notes.push("Set the intake to check that the result is still valid when the term starts.");
    return result({ id, label, rule, status: "unclear", value, notes });
  }
  if (met) return result({ id, label, rule, status: "met", value, notes });
  if (ex) notes.push(ex.text);
  return result({ id, label, rule, status: pending ? "unclear" : "concern", value, notes });
}

// ---------- letters and statement ----------
function lettersRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const need = cfg.letters;
  const total = facts.letters.length;
  const rule = `At least ${need.minCount} letters`;
  if (total === 0) return result({ id: "letters", label: "Reference letters", rule, status: "missing", value: "none" });
  return result({
    id: "letters",
    label: "Reference letters",
    rule,
    status: total >= need.minCount ? "met" : "concern",
    value: String(total),
  });
}

function statementRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const rule = cfg.statement.minWords ? `Statement of at least ${cfg.statement.minWords} words` : "Statement included";
  const s = facts.statement;
  if (!s) return result({ id: "statement", label: "Statement of interest", rule, status: "missing", value: "not found" });
  if (s.wordCount === undefined) {
    // Included, but its length was not entered. Only a length rule needs it.
    return result({
      id: "statement",
      label: "Statement of interest",
      rule,
      status: cfg.statement.minWords ? "unclear" : "met",
      value: cfg.statement.minWords ? "included, length not entered" : "included",
      notes: cfg.statement.minWords ? ["Enter the word count to check the minimum."] : [],
    });
  }
  return result({
    id: "statement",
    label: "Statement of interest",
    rule,
    status: s.wordCount >= cfg.statement.minWords ? "met" : "concern",
    value: `${s.wordCount} words`,
  });
}

export function evaluate(cfg: ProgramConfig, facts: Facts, asOf: Date = new Date()): Evaluation {
  const exemption = englishExemption(cfg, facts, asOf);
  // The checks on a document's content follow its setting. Required: always checked. Optional: checked
  // only when the applicant gave it (uploaded or entered). Off: not asked for, so not checked.
  const asked = (type: DocType, entered: boolean) => {
    const req = cfg.documents[type];
    return req === "required" || (req === "optional" && (entered || facts.documents.includes(type)));
  };
  const when = (on: boolean, rules: RuleResult[]) => (on ? rules : []);
  const gave = (lang: Language) => facts.english.some((r) => TEST_INFO[r.test].language === lang);
  const results: RuleResult[] = [
    ...documentRules(cfg, facts, exemption?.status === "exempt"),
    ...namesRule(facts),
    ...when(asked("statement", !!facts.statement), [statementRule(cfg, facts)]),
    ...when(asked("degree_certificate", !!facts.degree), [degreeRule(cfg, facts)]),
    // A transcript check that is not set up (no minimum average, no main-subject prefixes, no core courses) is left out.
    ...when(asked("transcript", !!facts.transcript), [
      ...(cfg.average.minPercent > 0 || cfg.average.minGpa4 > 0 ? [averageRule(cfg, facts)] : []),
      ...(cfg.mainSubject.codePrefixes.length > 0 ? [mainSubjectGradesRule(cfg, facts), ...failedCoursesRule(cfg, facts)] : []),
      ...(cfg.requiredSubjects.subjects.length > 0 ? [requiredSubjectsRule(cfg, facts)] : []),
    ]),
    // The country exemption is for the English test only.
    ...when(asked("english_test", gave("english")), [languageRule(cfg, facts, asOf, exemption, "english")]),
    ...when(asked("french_test", gave("french")), [languageRule(cfg, facts, asOf, null, "french")]),
    ...when(asked("reference_letter", facts.letters.length > 0), [lettersRule(cfg, facts)]),
  ];
  const summary: Record<Status, number> = { met: 0, concern: 0, missing: 0, unclear: 0 };
  for (const r of results) if (r.required) summary[r.status]++;
  return { summary, results };
}
