import { and, eq } from "drizzle-orm";
import { readConfig } from "./config/program-config.js";
import { getDb } from "./db/client.js";
import { applications, documents, evaluations, programs } from "./db/schema.js";

// Every lookup of a record goes through one of these, with the signed-in user's organization.
// A record that belongs to another organization comes back as undefined, exactly like one that
// does not exist, so a route cannot tell the two apart and cannot leak the other's data.

// Settings saved before a newer setting existed come back with that setting's default.
const withConfig = <T extends { config: unknown }>(row: T) => ({ ...row, config: readConfig(row.config) });

export async function orgPrograms(orgId: string) {
  const rows = await getDb().select().from(programs).where(eq(programs.orgId, orgId)).orderBy(programs.createdAt);
  return rows.map(withConfig);
}

export async function programInOrg(id: string, orgId: string) {
  const [row] = await getDb().select().from(programs).where(and(eq(programs.id, id), eq(programs.orgId, orgId)));
  return row && withConfig(row);
}

export async function orgApplications(orgId: string) {
  const rows = await getDb()
    .select({ app: applications })
    .from(applications)
    .innerJoin(programs, eq(applications.programId, programs.id))
    .where(eq(programs.orgId, orgId));
  return rows.map((r) => r.app);
}

export async function applicationInOrg(id: string, orgId: string) {
  const [row] = await getDb()
    .select({ app: applications })
    .from(applications)
    .innerJoin(programs, eq(applications.programId, programs.id))
    .where(and(eq(applications.id, id), eq(programs.orgId, orgId)));
  return row?.app;
}

export async function documentInOrg(id: string, orgId: string) {
  const [row] = await getDb()
    .select({ doc: documents })
    .from(documents)
    .innerJoin(applications, eq(documents.applicationId, applications.id))
    .innerJoin(programs, eq(applications.programId, programs.id))
    .where(and(eq(documents.id, id), eq(programs.orgId, orgId)));
  return row?.doc;
}

export async function evaluationInOrg(id: string, orgId: string) {
  const [row] = await getDb()
    .select({ ev: evaluations })
    .from(evaluations)
    .innerJoin(applications, eq(evaluations.applicationId, applications.id))
    .innerJoin(programs, eq(applications.programId, programs.id))
    .where(and(eq(evaluations.id, id), eq(programs.orgId, orgId)));
  return row?.ev;
}
