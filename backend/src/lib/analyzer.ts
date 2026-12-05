// Rule-based analyzer. It stands in for an LLM: the input (pages of text) and the
// output shape stay the same, so a model call can replace analyze() later.
//
// For each requirement it returns:
//   status:     "met" (appears met), "concern" (may not be met), "missing" (not found)
//   confidence: 0 to 1, how sure the tool is about that status
//   value:      what it extracted (for example "82%" or "IELTS 7")
//   passages:   the page and sentence it used
// It never accepts or rejects anyone. The human reviewer decides.
import { REQUIREMENTS } from "./requirements.js";
import type { Analysis, Finding, Passage, Status } from "../types.js";

const splitSentences = (t: string): string[] =>
  t.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

function* sentences(pages: string[]): Generator<Passage> {
  for (let i = 0; i < pages.length; i++) {
    for (const s of splitSentences(pages[i])) yield { page: i + 1, sentence: s };
  }
}

const find = (pages: string[], re: RegExp): Passage[] => {
  const out: Passage[] = [];
  for (const s of sentences(pages)) if (re.test(s.sentence)) out.push(s);
  return out;
};

const clamp = (n: number): number => Math.round(Math.max(0.05, Math.min(0.95, n)) * 100) / 100;
const sentenceWith = (page: string, token: string): string => splitSentences(page).find((s) => s.includes(token)) || page.slice(0, 120);

// ---- degree ----
function degree(pages: string[]): Finding {
  const hits = find(pages, /\b(bachelor|b\.?sc\.?|b\.?eng\.?|b\.?a\.?|b\.?tech)\b/i);
  if (!hits.length) return { status: "missing", confidence: 0.7, value: "no degree found", passages: [] };
  const related = hits.filter((h) =>
    /(computer science|software engineering|computer engineering|information technology|information systems|data science|mathematics)/i.test(h.sentence));
  if (related.length) return { status: "met", confidence: clamp(0.7 + 0.1 * Math.min(related.length, 2)), value: "related degree", passages: related };
  return { status: "concern", confidence: 0.75, value: "degree in another field", passages: hits };
}

// ---- overall average ----
function average(pages: string[]): Finding {
  const re = /(?:cumulative|overall|final|graduating)?\s*(?:average|gpa|grade point average)[^0-9]{0,25}(\d{1,3}(?:\.\d+)?)\s*(%|\/\s*100|\/\s*4(?:\.0)?|\/\s*10)?/i;
  const hits: (Passage & { num: number; scale: string })[] = [];
  for (const s of sentences(pages)) {
    const m = s.sentence.match(re);
    if (m) hits.push({ ...s, num: parseFloat(m[1]), scale: (m[2] || "").replace(/\s/g, "") });
  }
  if (!hits.length) return { status: "missing", confidence: 0.7, value: "no average found", passages: [] };
  const h = hits[0];
  const four = h.scale === "/4" || h.scale === "/4.0" || (!h.scale && h.num <= 4.3);
  const pct = four ? (h.num >= 3.0 ? 70 + (h.num - 3.0) * 20 : 60 + (h.num / 3.0) * 10) : h.scale === "/10" ? h.num * 10 : h.num;
  return {
    status: pct >= 70 ? "met" : "concern",
    confidence: clamp(h.scale ? 0.9 : 0.6),
    value: `${h.num}${h.scale || ""}`,
    passages: hits.map(({ page, sentence }) => ({ page, sentence })),
  };
}

// ---- computer science grades below 70% ----
const CS_COURSE = /(programming|data structures?|algorithms?|object[- ]oriented|database|operating systems?|computer networks?|software engineering|computer architecture|web development|artificial intelligence|computer graphics)/i;

function csGrades(pages: string[]): Finding {
  const all: (Passage & { grade: number })[] = [];
  for (const s of sentences(pages)) {
    const m = s.sentence.match(/^(.*?):\s*(\d{2,3})%\.?$/);
    if (m && CS_COURSE.test(m[1])) all.push({ ...s, grade: parseInt(m[2], 10) });
  }
  if (!all.length) return { status: "missing", confidence: 0.7, value: "no course grades found", passages: [] };
  const low = all.filter((g) => g.grade < 70);
  const passages = low.map(({ page, sentence }) => ({ page, sentence }));
  if (low.length >= 5) return { status: "concern", confidence: 0.85, value: `${low.length} of ${all.length} CS courses below 70%`, passages };
  return { status: "met", confidence: 0.8, value: `${low.length} of ${all.length} CS courses below 70%`, passages };
}

// ---- English proficiency ----
function english(pages: string[]): Finding {
  // The score is often in a different sentence from the test name, so read the whole page.
  for (let i = 0; i < pages.length; i++) {
    if (!/ielts/i.test(pages[i])) continue;
    const m = pages[i].match(/(?:overall|total)[^0-9]{0,25}(\d(?:\.\d)?)/i);
    if (!m) continue;
    const v = parseFloat(m[1]);
    const bands = [...pages[i].matchAll(/(listening|reading|writing|speaking)[^0-9]{0,5}(\d(?:\.\d)?)/gi)].map((b) => parseFloat(b[2]));
    const below6 = bands.some((b) => b < 6.0);
    const atSix = bands.filter((b) => b === 6.0).length;
    const ok = v >= 6.5 && !below6 && atSix <= 1;
    return {
      status: ok ? "met" : "concern",
      confidence: 0.9,
      value: `IELTS ${v}${bands.length ? ` (bands ${bands.join(", ")})` : ""}`,
      passages: [{ page: i + 1, sentence: sentenceWith(pages[i], m[1]) }],
    };
  }
  for (let i = 0; i < pages.length; i++) {
    if (!/toefl/i.test(pages[i])) continue;
    const m = pages[i].match(/(?:total|score)[^0-9]{0,25}(\d{2,3})/i);
    if (m) {
      const v = parseInt(m[1], 10);
      return { status: v >= 92 ? "met" : "concern", confidence: 0.85, value: `TOEFL iBT ${v}`, passages: [{ page: i + 1, sentence: sentenceWith(pages[i], m[1]) }] };
    }
  }
  for (let i = 0; i < pages.length; i++) {
    if (!/duolingo/i.test(pages[i])) continue;
    const m = pages[i].match(/(?:score|total)[^0-9]{0,25}(\d{2,3})/i);
    if (m) {
      const v = parseInt(m[1], 10);
      return { status: v >= 120 ? "met" : "concern", confidence: 0.85, value: `Duolingo ${v}`, passages: [{ page: i + 1, sentence: sentenceWith(pages[i], m[1]) }] };
    }
  }
  return { status: "missing", confidence: 0.75, value: "no test result found", passages: [] };
}

// ---- statement of interest ----
function statement(pages: string[]): Finding {
  const idx = pages.findIndex((p) => /statement of (interest|purpose)/i.test(p));
  if (idx < 0) return { status: "missing", confidence: 0.8, value: "no statement found", passages: [] };
  const words = pages[idx].split(/\s+/).length;
  return {
    status: "met",
    confidence: 0.8,
    value: `about ${words} words on page ${idx + 1}`,
    passages: [{ page: idx + 1, sentence: splitSentences(pages[idx])[0] }],
  };
}

// ---- letters of reference ----
function references(pages: string[]): Finding {
  const hits = find(pages, /\b(reference letter|letter of reference)\b/i);
  const n = hits.length;
  if (n >= 2) return { status: "met", confidence: 0.85, value: `${n} letters`, passages: hits };
  if (n === 1) return { status: "concern", confidence: 0.8, value: "1 letter", passages: hits };
  return { status: "missing", confidence: 0.75, value: "no letters found", passages: [] };
}

const RUNNERS: Record<string, (pages: string[]) => Finding> = { degree, average, grades: csGrades, english, statement, references };

export function analyze(pages: string[]): Analysis {
  const results = REQUIREMENTS.map((r) => ({
    id: r.id,
    label: r.label,
    rule: r.rule,
    ...RUNNERS[r.id](pages),
  }));
  const count = (s: Status): number => results.filter((r) => r.status === s).length;
  return {
    pageCount: pages.length,
    summary: { met: count("met"), concern: count("concern"), missing: count("missing") },
    results,
  };
}
