import test from "node:test";
import assert from "node:assert/strict";
import { NEW_PROGRAM_CONFIG, readConfig } from "../config/program-config.js";
import { MAC } from "../config/uwindsor-programs.js";
import { MSC_CS, PHD_CS } from "../config/uwindsor-programs.js";
import { GRADUATE_CALENDAR, NAME_CHECK } from "../config/uwindsor-sources.js";
import { evaluate } from "./evaluate.js";
import { emptyFacts } from "./facts-schema.js";

// SRS NFR-04: thresholds "name their source". Every check the three programs show links to where its rule
// is published, so a reviewer can open the reference behind any result.
const programs = [MAC, MSC_CS, PHD_CS];

for (const cfg of programs) {
  test(`sources: every check of ${cfg.programName} has a source`, () => {
    // With nothing uploaded, every check the program asks for still shows, as not found.
    const ids = new Set(evaluate(cfg, emptyFacts()).results.map((r) => (r.id.startsWith("doc_") ? "documents" : r.id)));
    for (const id of ids) assert.ok(cfg.sources[id]?.length, `${id} has no source`);
  });

  test(`sources: ${cfg.programName} links every published source, calendar quotes to their page`, () => {
    for (const [id, list] of Object.entries(cfg.sources)) {
      for (const s of list) {
        if (s === NAME_CHECK || s.label === NAME_CHECK.label) continue; // UAdmit's own check has no page
        assert.ok(s.url, `${id}: ${s.label} has no link`);
        if (s.label.startsWith("Graduate Calendar")) assert.match(s.url!, /#page=\d+$/, `${id}: ${s.label}`);
      }
    }
  });
}

// The calendar's label and link come from one record; they must name the same edition.
test("sources: the calendar link opens the edition its label names", () => {
  const file = `graduate_calendar_${GRADUATE_CALENDAR.edition.toLowerCase().replace(" ", "_")}`;
  assert.ok(GRADUATE_CALENDAR.url.includes(file), `${GRADUATE_CALENDAR.url} is not ${GRADUATE_CALENDAR.edition}`);
  const cited = programs.flatMap((cfg) => Object.values(cfg.sources).flat()).filter((s) => s.label.startsWith("Graduate Calendar"));
  assert.ok(cited.length > 0);
  for (const s of cited) assert.ok(s.label.includes(GRADUATE_CALENDAR.edition) && s.url!.startsWith(GRADUATE_CALENDAR.url), s.label);
});

test("sources: a program saved before sources existed reads with none, and a new program starts with none", () => {
  const saved = structuredClone(MAC) as Record<string, unknown>;
  delete saved.sources;
  assert.deepEqual(readConfig(saved).sources, {});
  assert.deepEqual(NEW_PROGRAM_CONFIG.sources, {});
});
