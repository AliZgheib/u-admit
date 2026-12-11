import {
  DOC_LABELS,
  DOC_TYPES,
  type DocType,
  type ProgramConfig,
} from "../config/program-config.js";
import { GRADING_SCALES, percentToGpa } from "../config/grading-scales.js";
import type { Course, EnglishResult, Evaluation, Facts, RuleResult, Status } from "./types.js";

const lc = (s: string) => s.toLowerCase();
const monthsBetween = (from: Date, to: Date) =>
  (to.getFullYear() - from.getFullYear()) * 12 + (to.getMonth() - from.getMonth()) - (to.getDate() < from.getDate() ? 1 : 0);

function result(r: Omit<RuleResult, "notes" | "required"> & { notes?: string[]; required?: boolean }): RuleResult {
  return { notes: [], required: true, ...r };
}

// ---------- documents ----------
function documentRules(cfg: ProgramConfig, facts: Facts): RuleResult[] {
  const out: RuleResult[] = [];
  for (const t of DOC_TYPES as readonly DocType[]) {
    const req = cfg.documents[t];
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

// ---------- degree ----------
function degreeRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const rule = `${cfg.degree.minYears}-year degree in a related field`;
  const d = facts.degree;
  if (!d) return result({ id: "degree", label: "Degree", rule, status: "missing", value: "no degree information" });
  const notes: string[] = [];
  const years = cfg.degree.useRecognizedYears && d.recognizedYears ? d.recognizedYears : d.programYears;
  if (cfg.degree.useRecognizedYears && d.recognizedYears && d.recognizedYears !== d.programYears) {
    notes.push(`The recognition letter states ${d.recognizedYears} years. The program length is ${d.programYears} years.`);
  }
  const related = cfg.degree.relatedFields.some((f) => lc(d.field).includes(lc(f)));
  if (!related) notes.push(`Field "${d.field}" is not in the list of related fields.`);
  if (years < cfg.degree.minYears) notes.push(`Counted as ${years} years, below the ${cfg.degree.minYears} required.`);
  const ok = related && years >= cfg.degree.minYears;
  return result({
    id: "degree",
    label: "Degree",
    rule,
    status: ok ? "met" : "concern",
    value: `${d.title}, ${d.field}, ${years} years`,
    notes,
  });
}

// ---------- average ----------
function averageRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const rule = `Average of at least ${cfg.average.minPercent}%`;
  const t = facts.transcript;
  if (!t || t.cumulativeGpa === undefined) {
    return result({ id: "average", label: "Academic average", rule, status: "missing", value: "no average found" });
  }
  const scale = GRADING_SCALES[t.gradingScaleId];
  if (!scale) {
    return result({
      id: "average",
      label: "Academic average",
      rule,
      status: "concern",
      value: `GPA ${t.cumulativeGpa}`,
      notes: [`No grading scale named "${t.gradingScaleId}". An admin needs to add it.`],
    });
  }
  const minGpa = percentToGpa(scale, cfg.average.minPercent);
  const ok = t.cumulativeGpa >= minGpa;
  return result({
    id: "average",
    label: "Academic average",
    rule,
    status: ok ? "met" : "concern",
    value: `GPA ${t.cumulativeGpa} of ${scale.maxGpa}`,
    notes: [`On this scale ${cfg.average.minPercent}% is a GPA of ${minGpa.toFixed(2)}.`],
  });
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

function csGradesRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const g = cfg.csGrades;
  const rule = `At most ${g.maxBelow} computer science grades below ${g.threshold}% (${g.retakePolicy} attempt counts)`;
  const courses = facts.transcript?.courses;
  if (!courses) return result({ id: "cs_grades", label: "Computer science grades", rule, status: "missing", value: "no courses found" });
  const prefixes = g.csCodePrefixes.map(lc);
  const cs = courses.filter((c) => prefixes.some((p) => lc(c.code).startsWith(p)));
  const counted = pickAttempts(cs, g.retakePolicy);
  if (!counted.length) return result({ id: "cs_grades", label: "Computer science grades", rule, status: "missing", value: "no computer science grades found" });
  const below = counted.filter((c) => (c.percent ?? 0) < g.threshold);
  return result({
    id: "cs_grades",
    label: "Computer science grades",
    rule,
    status: below.length <= g.maxBelow ? "met" : "concern",
    value: `${below.length} of ${counted.length} below ${g.threshold}%`,
    notes: below.map((c) => `${c.code} ${c.title}: ${c.percent}%`),
  });
}

// ---------- core courses ----------
function coreCoursesRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const c = cfg.coreCourses;
  const rule = `Core courses with at least ${c.minPercent}%, at most ${c.maxMissing} not taken`;
  const courses = facts.transcript?.courses;
  if (!courses) return result({ id: "core_courses", label: "Core computer science courses", rule, status: "missing", value: "no courses found" });
  const graded = pickAttempts(courses, "latest");
  const missing: string[] = [];
  const low: string[] = [];
  let found = 0;
  for (const cat of c.categories) {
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
    id: "core_courses",
    label: "Core computer science courses",
    rule,
    status: ok ? "met" : "concern",
    value: `${found} of ${c.categories.length} found`,
    notes,
  });
}

// ---------- english ----------
function englishRule(cfg: ProgramConfig, facts: Facts, asOf: Date): RuleResult {
  const enabled = (Object.keys(cfg.english.tests) as (keyof typeof cfg.english.tests)[]).filter((t) => cfg.english.tests[t].enabled);
  const rule = enabled
    .map((t) => {
      const s = cfg.english.tests[t];
      return `${t.toUpperCase()} ${s.minOverall}${s.minBand !== null ? ` (no part below ${s.minBand})` : ""}`;
    })
    .join(" or ");
  if (!facts.english.length) return result({ id: "english", label: "English proficiency", rule, status: "missing", value: "no test result" });
  const notes: string[] = [];
  let met: EnglishResult | undefined;
  for (const r of facts.english) {
    const s = cfg.english.tests[r.test];
    if (!s.enabled) {
      notes.push(`${r.test.toUpperCase()} is not an accepted test.`);
      continue;
    }
    const age = monthsBetween(new Date(r.testDate), asOf);
    if (age > cfg.english.maxAgeMonths) {
      notes.push(`${r.test.toUpperCase()} from ${r.testDate} is older than ${cfg.english.maxAgeMonths} months.`);
      continue;
    }
    if (r.overall < s.minOverall) {
      notes.push(`${r.test.toUpperCase()} overall ${r.overall} is below ${s.minOverall}.`);
      continue;
    }
    if (s.minBand !== null && r.bands) {
      const bad = Object.entries(r.bands).filter(([, v]) => v < s.minBand!);
      if (bad.length) {
        notes.push(`${r.test.toUpperCase()} ${bad.map(([k, v]) => `${k} ${v}`).join(", ")} below ${s.minBand}.`);
        continue;
      }
    }
    met = met ?? r;
  }
  const value = facts.english.map((r) => `${r.test.toUpperCase()} ${r.overall}`).join(", ");
  return result({ id: "english", label: "English proficiency", rule, status: met ? "met" : "concern", value, notes });
}

// ---------- letters and statement ----------
function lettersRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const need = cfg.letters;
  const total = facts.letters.length;
  const academic = facts.letters.filter((l) => l.kind === "academic").length;
  const rule = `At least ${need.minCount} letters${need.minAcademic ? `, ${need.minAcademic} academic` : ""}`;
  if (total === 0) return result({ id: "letters", label: "Reference letters", rule, status: "missing", value: "none" });
  const ok = total >= need.minCount && academic >= need.minAcademic;
  return result({
    id: "letters",
    label: "Reference letters",
    rule,
    status: ok ? "met" : "concern",
    value: `${total} (${academic} academic)`,
  });
}

function statementRule(cfg: ProgramConfig, facts: Facts): RuleResult {
  const rule = cfg.statement.minWords ? `Statement of at least ${cfg.statement.minWords} words` : "Statement included";
  const s = facts.statement;
  if (!s) return result({ id: "statement", label: "Statement of interest", rule, status: "missing", value: "not found" });
  return result({
    id: "statement",
    label: "Statement of interest",
    rule,
    status: s.wordCount >= cfg.statement.minWords ? "met" : "concern",
    value: `${s.wordCount} words`,
  });
}

export function evaluate(cfg: ProgramConfig, facts: Facts, asOf: Date = new Date()): Evaluation {
  const results: RuleResult[] = [
    degreeRule(cfg, facts),
    averageRule(cfg, facts),
    csGradesRule(cfg, facts),
    coreCoursesRule(cfg, facts),
    englishRule(cfg, facts, asOf),
    lettersRule(cfg, facts),
    statementRule(cfg, facts),
    ...documentRules(cfg, facts),
  ];
  const summary: Record<Status, number> = { met: 0, concern: 0, missing: 0 };
  for (const r of results) if (r.required) summary[r.status]++;
  return { summary, results };
}
