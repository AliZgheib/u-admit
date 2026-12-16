import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { inArray } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { applications, auditLog, decisions, evaluations, reviewerFeedback } from "../db/schema.js";
import { orgPrograms } from "../scope.js";
import { evaluate } from "../rules/evaluate.js";
import type { ProgramConfig, TestKey } from "../config/program-config.js";
import type { Course, EnglishResult, Facts } from "../rules/types.js";

// Fills a university with made-up applications so the Overview and the Applications list have something to
// show: many programs, intakes and statuses, evaluated by the real rules engine, with decisions and reviewer
// answers. Everything it adds has created_by "demo-seed", so --clear removes exactly that and nothing else.
//
//   npm run demo:seed -- --org <Clerk organization id> [--count 80] [--write]
//   npm run demo:seed -- --org <Clerk organization id> --clear [--write]
//
// A dry run by default. The names are invented. It uses DATABASE_URL from .env.

const TAG = "demo-seed";

// A small seeded generator, so the same command makes the same data.
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20261216);
const between = (a: number, b: number) => a + rnd() * (b - a);
const int = (a: number, b: number) => Math.floor(between(a, b + 1));
const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
const chance = (p: number) => rnd() < p;
const round = (n: number, step: number) => Math.round(n / step) * step;
const weighted = <T,>(items: [T, number][]): T => {
  let r = rnd() * items.reduce((a, [, w]) => a + w, 0);
  for (const [v, w] of items) if ((r -= w) <= 0) return v;
  return items[items.length - 1][0];
};

const FIRST = ["Aarav", "Priya", "Wei", "Mei", "Chinedu", "Amina", "Omar", "Layla", "Mateus", "Camila", "Hiro", "Yuki", "Arjun", "Sana", "Tariq", "Nadia", "Kwame", "Efua", "Dmitri", "Elena", "Sofia", "Lucas", "Minh", "Linh", "Ravi", "Anika", "Farid", "Zara", "Tomas", "Ingrid", "Diego", "Valeria", "Jamal", "Fatima", "Noah", "Emma", "Liam", "Olivia", "Hassan", "Mariam"];
const LAST = ["Sharma", "Patel", "Chen", "Wang", "Okafor", "Bello", "Haddad", "Rahman", "Silva", "Costa", "Tanaka", "Sato", "Reddy", "Khan", "Mirza", "Ahmed", "Mensah", "Owusu", "Petrov", "Ivanova", "Garcia", "Lopez", "Nguyen", "Tran", "Iyer", "Gupta", "Karimi", "Hosseini", "Novak", "Larsen", "Torres", "Mendez", "Williams", "Singh", "Campbell", "Roy", "Abbasi", "Yilmaz", "Dube", "Fernandes"];
const COUNTRIES = ["India", "China", "Nigeria", "Pakistan", "Bangladesh", "Iran", "Ghana", "Brazil", "Egypt", "Vietnam", "Sri Lanka", "Nepal", "Turkey", "Mexico"];

type Discipline = "cs" | "bio" | "chem" | "phys" | "math" | "env";
const DISCIPLINES: Record<Discipline, { match: RegExp; field: string; prefix: string; titles: string[] }> = {
  cs: { match: /Comput/, field: "Computer Science", prefix: "COMP", titles: ["Data Structures", "Computer Networks", "Software Engineering", "Artificial Intelligence", "Computer Architecture", "Web Programming", "Numerical Methods", "Compilers"] },
  bio: { match: /Biological/, field: "Biology", prefix: "BIOL", titles: ["Cell Biology", "Genetics", "Ecology", "Microbiology", "Biochemistry", "Physiology", "Evolution", "Molecular Biology"] },
  chem: { match: /Chemistry/, field: "Chemistry", prefix: "CHEM", titles: ["Organic Chemistry", "Physical Chemistry", "Analytical Chemistry", "Inorganic Chemistry", "Biochemistry", "Spectroscopy", "Thermodynamics", "Quantum Chemistry"] },
  phys: { match: /Physics/, field: "Physics", prefix: "PHYS", titles: ["Classical Mechanics", "Electromagnetism", "Quantum Mechanics", "Thermodynamics", "Optics", "Statistical Mechanics", "Solid State Physics", "Relativity"] },
  math: { match: /Mathematics/, field: "Mathematics", prefix: "MATH", titles: ["Real Analysis", "Linear Algebra", "Probability", "Mathematical Statistics", "Abstract Algebra", "Differential Equations", "Numerical Analysis", "Regression"] },
  env: { match: /Environmental/, field: "Environmental Science", prefix: "ENVR", titles: ["Environmental Chemistry", "Ecology", "Hydrology", "Geology", "Climate Science", "GIS", "Toxicology", "Soil Science"] },
};
const disciplineOf = (name: string): Discipline => (Object.keys(DISCIPLINES) as Discipline[]).find((d) => DISCIPLINES[d].match.test(name)) ?? "cs";

// How many applications each program gets, relative to the others.
const programWeight = (name: string) => (/Applied Computing/.test(name) ? 20 : /Computer Science/.test(name) ? (/PhD/.test(name) ? 6 : 11) : /PhD/.test(name) ? 3 : 5);

const INTAKES: [string, number][] = [["Summer 2026", 7], ["Fall 2026", 14], ["Winter 2027", 16], ["Summer 2027", 12], ["Fall 2027", 18], ["Winter 2028", 6], ["Summer 2028", 4], ["Fall 2028", 3]];
const TERM_MONTH = { Winter: 0, Summer: 4, Fall: 8 } as const;
const termStart = (intake: string) => {
  const [term, year] = intake.split(" ");
  return new Date(Date.UTC(Number(year), TERM_MONTH[term as keyof typeof TERM_MONTH], 1));
};
const DAY = 86400000;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

type Tier = "strong" | "mixed" | "weak";
type Status = "draft" | "in_review" | "decided";

function statusFor(intake: string, now: Date): Status {
  const days = (termStart(intake).getTime() - now.getTime()) / DAY;
  if (days < 0) return weighted<Status>([["decided", 84], ["in_review", 12], ["draft", 4]]);
  if (days < 200) return weighted<Status>([["decided", 34], ["in_review", 42], ["draft", 24]]);
  return weighted<Status>([["decided", 12], ["in_review", 38], ["draft", 50]]);
}

function makeCourses(cfg: ProgramConfig, d: Discipline, tier: Tier, avg: number): Course[] {
  const info = DISCIPLINES[d];
  const grade = () => Math.max(35, Math.min(99, Math.round(avg + between(-8, 8))));
  const courses: Course[] = [];
  const add = (title: string, prefix: string, year: number, percent: number | null = grade(), status: Course["status"] = "completed") =>
    courses.push({ code: `${prefix}-${year}${int(100, 899)}`, title, percent, status, credits: 3, year, term: `Fall ${2018 + year}` });
  // The subjects a program expects, found by the words in a course title.
  for (const s of cfg.requiredSubjects.subjects) if (chance(tier === "strong" ? 0.95 : tier === "mixed" ? 0.8 : 0.5)) add(s.label, "COMP", int(2, 4));
  const titles = [...info.titles].sort(() => rnd() - 0.5).slice(0, 6 - Math.min(2, courses.length));
  titles.forEach((t, i) => add(t, info.prefix, 1 + (i % 4)));
  if (tier === "weak" && chance(0.45)) add(pick(info.titles), info.prefix, 2, 42, "failed");
  return courses;
}

function makeEnglish(cfg: ProgramConfig, tier: Tier, now: Date): EnglishResult | null {
  const enabled = (Object.entries(cfg.languageTests.tests) as [TestKey, { enabled: boolean }][]).filter(([k, t]) => t.enabled && ["ielts", "toefl", "toefl_2026", "pearson", "duolingo"].includes(k)).map(([k]) => k);
  const test = weighted<TestKey>(enabled.map((k) => [k, k === "ielts" ? 5 : k === "duolingo" ? 1 : 3]));
  const ago = (min: number, max: number) => dateOnly(addDays(now, -int(min, max) * 30));
  const band = (overall: number) => ({ listening: round(overall + between(-0.5, 0.5), 0.5), reading: round(overall + between(-0.5, 0.5), 0.5), writing: round(overall + between(-0.5, 0.5), 0.5), speaking: round(overall + between(-0.5, 0.5), 0.5) });
  const t = (strong: [number, number], mixed: [number, number], weak: [number, number]) => between(...(tier === "strong" ? strong : tier === "mixed" ? mixed : weak));
  switch (test) {
    case "ielts": { const overall = round(t([7, 8], [6.5, 7], [5.5, 6.5]), 0.5); return { test, overall, bands: band(overall), testDate: ago(1, 20) }; }
    case "toefl": { const overall = Math.round(t([100, 115], [83, 98], [65, 82])); return { test, overall, testDate: ago(12, 22) }; }
    case "toefl_2026": { const overall = round(t([5, 6], [4.5, 5], [3, 4.4]), 0.5); return { test, overall, testDate: ago(0, 9) }; }
    case "pearson": return { test, overall: Math.round(t([70, 80], [62, 69], [50, 61])), testDate: ago(1, 20) };
    default: return { test, overall: Math.round(t([125, 140], [115, 124], [90, 114])), testDate: ago(1, 20) };
  }
}

function makeFacts(cfg: ProgramConfig, name: string, intake: string, status: Status, now: Date): Facts {
  const d = disciplineOf(name);
  const tier = weighted<Tier>([["strong", 45], ["mixed", 35], ["weak", 20]]);
  const phd = /PhD/.test(name);
  const field = tier === "weak" && chance(0.35) ? "Business Administration" : DISCIPLINES[d].field;
  const canadian = chance(0.2);
  const avg = tier === "strong" ? between(79, 92) : tier === "mixed" ? between(69, 79) : between(58, 70);
  const required = (Object.entries(cfg.documents) as [Facts["documents"][number], string][]).filter(([, v]) => v === "required").map(([k]) => k);
  const exempt = canadian;
  const documents = required.filter((k) => !(k === "english_test" && exempt)).filter(() => status === "draft" ? chance(0.4) : chance(tier === "strong" ? 1 : tier === "mixed" ? 0.92 : 0.75));
  const facts: Facts = { documents, english: [], letters: [], intake };
  const country = canadian ? "Canada" : pick(COUNTRIES);
  const awarded = canadian ? addDays(now, -int(3, 20) * 30) : addDays(now, -int(2, 7) * 365 - int(0, 300));
  if (status !== "draft" || chance(0.5)) {
    facts.degree = {
      title: phd ? `Master of Science in ${field}` : `Bachelor of Science (Honours) in ${field}`,
      field,
      programYears: phd ? 2 : tier === "weak" && chance(0.25) ? 3 : 4,
      level: phd ? "master" : "bachelor",
      country,
      awardedOn: dateOnly(awarded),
    };
  }
  if (status !== "draft" || chance(0.35)) {
    const overall = Math.round(avg);
    const asGpa = chance(0.15);
    facts.transcript = {
      average: asGpa ? { value: Math.round(Math.min(4, 2 + (avg - 55) / 14) * 10) / 10, scale: "gpa4" } : { value: overall, scale: "percent" },
      courses: makeCourses(cfg, d, tier, avg),
    };
    if (cfg.average.lastYearsPercent !== null && avg < cfg.average.minPercent && chance(0.6)) facts.transcript.lastYearsAverage = Math.round(avg + between(1, 9));
  }
  if (!exempt && (status !== "draft" || chance(0.4)) && chance(tier === "weak" ? 0.85 : 0.97)) {
    const e = makeEnglish(cfg, tier, now);
    if (e) facts.english = [e];
  }
  if (cfg.documents.statement === "required" && documents.includes("statement")) facts.statement = { wordCount: chance(0.85) ? int(350, 900) : undefined };
  const letters = tier === "strong" ? cfg.letters.minCount : tier === "mixed" ? cfg.letters.minCount - (chance(0.2) ? 1 : 0) : int(0, cfg.letters.minCount);
  facts.letters = documents.includes("reference_letter") ? Array.from({ length: Math.max(0, letters) }, () => ({})) : [];
  return facts;
}

// What a reviewer would plausibly decide, from the tool's results, with some disagreement.
function outcomeFor(summary: { met: number; concern: number; missing: number; unclear: number }) {
  const bad = summary.concern + summary.missing;
  if (bad === 0 && summary.unclear === 0) return weighted([["admit", 88], ["admit_conditionally", 12]] as const);
  if (summary.missing > 0 && summary.concern <= 1) return weighted([["request_documents", 55], ["admit_conditionally", 25], ["do_not_admit", 20]] as const);
  if (bad >= 3) return weighted([["do_not_admit", 78], ["request_documents", 17], ["admit_conditionally", 5]] as const);
  return weighted([["admit_conditionally", 52], ["admit", 18], ["request_documents", 18], ["do_not_admit", 12]] as const);
}
const NOTES: Record<string, string[]> = {
  admit: ["Strong file, meets every requirement.", "Clear admit."],
  admit_conditionally: ["Admit once the final transcript and language result are confirmed.", "Conditions: missing prerequisite course to be completed."],
  request_documents: ["Asked the applicant for the missing documents.", "Waiting on a reference letter and an updated transcript."],
  do_not_admit: ["Below the minimum average and the language requirement.", "Does not meet the degree requirement."],
};

async function clear(org: string, write: boolean) {
  const db = getDb();
  const rows = (await orgApplicationsOf(org)).filter((a) => a.createdBy === TAG);
  console.log(`demo applications in this organization: ${rows.length}`);
  if (!write) return console.log("Dry run: nothing deleted. Add --write to remove them.");
  const ids = rows.map((r) => r.id);
  if (ids.length) {
    await db.delete(decisions).where(inArray(decisions.applicationId, ids));
    await db.delete(applications).where(inArray(applications.id, ids));
  }
  await db.insert(auditLog).values({ actor: TAG, action: "demo.clear", entity: "application", detail: { count: ids.length } });
  console.log(`Removed ${ids.length} demo applications with their documents, evaluations, decisions and answers.`);
}

async function orgApplicationsOf(org: string) {
  const { orgApplications } = await import("../scope.js");
  return orgApplications(org);
}

async function main() {
  const { values } = parseArgs({ options: { org: { type: "string" }, count: { type: "string", default: "80" }, write: { type: "boolean", default: false }, clear: { type: "boolean", default: false } } });
  const org = values.org;
  if (!org?.startsWith("org_")) throw new Error("Usage: npm run demo:seed -- --org <organization id> [--count 80] [--clear] [--write]");
  if (values.clear) return clear(org, values.write ?? false);

  const now = new Date();
  const programs = await orgPrograms(org);
  if (programs.length === 0) throw new Error("This organization has no programs yet. Run programs:apply first.");
  const used = new Set<string>();
  const nameOf = () => {
    for (;;) {
      const n = `${pick(FIRST)} ${pick(LAST)}`;
      if (!used.has(n)) return used.add(n), n;
    }
  };

  const appRows: (typeof applications.$inferInsert)[] = [];
  const evalRows: (typeof evaluations.$inferInsert)[] = [];
  const decRows: (typeof decisions.$inferInsert)[] = [];
  const fbRows: (typeof reviewerFeedback.$inferInsert)[] = [];

  const count = Number(values.count);
  for (let i = 0; i < count; i++) {
    const prog = weighted(programs.map((p) => [p, programWeight(p.name)] as [(typeof programs)[number], number]));
    const intake = weighted(INTAKES);
    const status = statusFor(intake, now);
    const start = termStart(intake);
    const from = new Date(Math.max(addDays(start, -240).getTime(), Date.UTC(2026, 2, 1)));
    const to = new Date(Math.min(addDays(now, -1).getTime(), addDays(start, -20).getTime()));
    const created = new Date(from.getTime() + rnd() * Math.max(DAY, to.getTime() - from.getTime()));
    const facts = makeFacts(prog.config, prog.name, intake, status, now);
    const id = randomUUID();
    let touched = created;

    if (status !== "draft") {
      const evalAt = new Date(Math.min(now.getTime() - 3600000, created.getTime() + between(0.5, 9) * DAY));
      const result = evaluate(prog.config, facts, evalAt);
      const evalId = randomUUID();
      evalRows.push({ id: evalId, applicationId: id, programVersion: prog.version, configSnapshot: prog.config, factsSnapshot: facts, result, createdBy: TAG, createdAt: evalAt });
      touched = evalAt;
      let decidedAt = evalAt;
      if (status === "decided") {
        decidedAt = new Date(Math.min(now.getTime() - 1800000, evalAt.getTime() + between(0.3, 14) * DAY));
        const outcome = outcomeFor(result.summary);
        decRows.push({ applicationId: id, evaluationId: evalId, outcome, note: pick(NOTES[outcome]), decidedBy: TAG, decidedAt });
        touched = decidedAt;
      }
      if (status === "decided" || chance(0.35)) {
        const checked = [...result.results].filter((r) => r.required).sort(() => rnd() - 0.5).slice(0, int(2, 5));
        for (const r of checked) fbRows.push({ evaluationId: evalId, ruleId: r.id, agreed: chance(r.status === "met" ? 0.96 : 0.8), givenBy: TAG, givenAt: new Date(Math.max(evalAt.getTime(), decidedAt.getTime()) - 60000) });
      }
    }
    appRows.push({ id, programId: prog.id, applicantName: nameOf(), intake, status, facts, createdBy: TAG, createdAt: created, updatedAt: touched });
  }

  const by = (rows: { status?: string }[]) => rows.reduce<Record<string, number>>((m, r) => ((m[r.status ?? ""] = (m[r.status ?? ""] ?? 0) + 1), m), {});
  console.log(`applications: ${appRows.length}`, by(appRows));
  console.log(`evaluations: ${evalRows.length}, decisions: ${decRows.length}, reviewer answers: ${fbRows.length}`);
  if (!values.write) return console.log("Dry run: nothing written. Add --write to add them.");

  const db = getDb();
  await db.insert(applications).values(appRows);
  if (evalRows.length) await db.insert(evaluations).values(evalRows);
  if (decRows.length) await db.insert(decisions).values(decRows);
  if (fbRows.length) await db.insert(reviewerFeedback).values(fbRows);
  await db.insert(auditLog).values({ actor: TAG, action: "demo.seed", entity: "application", detail: { count: appRows.length } });
  console.log("Written. Remove them later with: npm run demo:seed -- --org <id> --clear --write");
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
