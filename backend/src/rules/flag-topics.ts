import type { RuleResult } from "./types.js";

// The Overview counts what is flagged by topic, not by check. A topic can have a document check (was the file
// uploaded?) and a value check (is what it says right?): "English test result" and "English proficiency" are
// both English. An application is flagged once per topic, as the worst of its checks.

const TOPICS: Record<string, { key: string; label: string }> = {
  doc_english_test: { key: "english", label: "English proficiency" },
  english: { key: "english", label: "English proficiency" },
  doc_french_test: { key: "french", label: "French proficiency" },
  french: { key: "french", label: "French proficiency" },
  doc_statement: { key: "statement", label: "Statement of interest" },
  statement: { key: "statement", label: "Statement of interest" },
  doc_reference_letter: { key: "letters", label: "Reference letters" },
  letters: { key: "letters", label: "Reference letters" },
  doc_degree_certificate: { key: "degree", label: "Degree" },
  degree: { key: "degree", label: "Degree" },
  doc_transcript: { key: "transcript", label: "Transcript and average" },
  average: { key: "transcript", label: "Transcript and average" },
};

export type Flag = "concern" | "unclear" | "missing";
const SEVERITY: Record<Flag, number> = { concern: 3, unclear: 2, missing: 1 };

export const topicOf = (r: Pick<RuleResult, "id" | "label">) => TOPICS[r.id] ?? { key: r.id, label: r.label };

// The topics one evaluation flags, each with its worst status. Optional checks and met checks flag nothing.
export function flaggedTopics(results: RuleResult[]): { key: string; label: string; status: Flag }[] {
  const worst = new Map<string, { key: string; label: string; status: Flag }>();
  for (const r of results) {
    if (!r.required || r.status === "met") continue;
    const t = topicOf(r);
    const cur = worst.get(t.key);
    if (!cur || SEVERITY[r.status as Flag] > SEVERITY[cur.status]) worst.set(t.key, { ...t, status: r.status as Flag });
  }
  return [...worst.values()];
}
