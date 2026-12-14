import { parseArgs } from "node:util";
import { and, eq } from "drizzle-orm";
import { planPrograms, type Step } from "../config/apply-programs.js";
import { UWINDSOR_PROGRAMS } from "../config/uwindsor-programs.js";
import { getDb } from "../db/client.js";
import { auditLog, programs } from "../db/schema.js";

// Applies the programs defined in config/uwindsor-programs.ts to one university on the site, the way the
// Programs page saves them: valid settings, a new version, who changed it, and an audit entry that keeps the
// old settings. A dry run by default; add --write to apply. Programs the file does not define are left alone.
//
//   npm run programs:apply -- --org <Clerk organization id> --actor <Clerk user id of an admin> [--write]
//
// It uses DATABASE_URL from .env, so it writes to whatever database that points to.

const USAGE = "Usage: npm run programs:apply -- --org <organization id> --actor <admin user id> [--write]";

// A value short enough to read on one line.
const show = (v: unknown) => {
  const s = JSON.stringify(v);
  if (s === undefined) return "(none)";
  return s.length > 90 ? `${s.slice(0, 87)}...` : s;
};

function describe(step: Step): string {
  if (step.kind === "create") return `create:    ${step.name} (new program)`;
  if (step.kind === "unchanged") return `unchanged: ${step.name} v${step.version}`;
  return [
    `update:    ${step.name} v${step.version} to v${step.version + 1}`,
    ...step.changes.map((c) => `    ${c.path}: ${show(c.from)} -> ${show(c.to)}`),
  ].join("\n");
}

async function main() {
  const { values } = parseArgs({
    options: { org: { type: "string" }, actor: { type: "string" }, write: { type: "boolean", default: false } },
  });
  const { org, actor } = values;
  if (!org?.startsWith("org_") || !actor?.startsWith("user_")) throw new Error(USAGE);
  const db = getDb();
  const saved = await db
    .select({ id: programs.id, name: programs.name, version: programs.version, config: programs.config })
    .from(programs)
    .where(eq(programs.orgId, org));
  const plan = planPrograms(UWINDSOR_PROGRAMS, saved);
  for (const step of plan.steps) console.log(describe(step));
  for (const p of plan.untouched) console.log(`left alone: ${p.name} (not in the file)`);
  const work = plan.steps.filter((s) => s.kind !== "unchanged");
  if (!values.write) {
    console.log(work.length ? `\nDry run: nothing written. Add --write to apply ${work.length} change(s).` : "\nNothing to change.");
    return;
  }
  for (const step of work) {
    if (step.kind === "create") {
      const [row] = await db.insert(programs).values({ orgId: org, name: step.name, config: step.config, updatedBy: actor }).returning();
      await db.insert(auditLog).values({ actor, action: "program.create", entity: "program", entityId: row.id, detail: { copiedFrom: null, via: "apply-programs" } });
      console.log(`created: ${step.name} v${row.version}`);
    } else if (step.kind === "update") {
      // Only when nobody saved the program since the plan was made.
      const [row] = await db
        .update(programs)
        .set({ config: step.config, name: step.name, version: step.version + 1, updatedBy: actor, updatedAt: new Date() })
        .where(and(eq(programs.id, step.id), eq(programs.orgId, org), eq(programs.version, step.version)))
        .returning();
      if (!row) throw new Error(`${step.name} was saved by someone else since the plan was made. Run the dry run again.`);
      await db.insert(auditLog).values({ actor, action: "program.update", entity: "program", entityId: row.id, detail: { version: row.version, via: "apply-programs", previous: step.previous } });
      console.log(`updated: ${step.name} v${row.version}`);
    }
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
