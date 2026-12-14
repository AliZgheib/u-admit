import { programConfigSchema, readConfig, type ProgramConfig } from "./program-config.js";

// Works out what applying programs defined in code to a university would change on the site. Nothing here
// touches the database: the script in src/scripts/apply-programs.ts reads the saved programs, asks for a
// plan, shows it, and writes it only when asked.

// A program as the code defines it. previousNames: names it had on the site before, so a renamed program is
// updated instead of being added a second time.
export interface ProgramDefinition {
  config: ProgramConfig;
  previousNames?: string[];
}

// A program as it is saved on the site. Its settings are read as the app reads them (readConfig).
export interface SavedProgram {
  id: string;
  name: string;
  version: number;
  config: unknown;
}

export interface Change {
  path: string;
  from: unknown;
  to: unknown;
}

export type Step =
  | { kind: "create"; name: string; config: ProgramConfig }
  | { kind: "update"; name: string; id: string; version: number; config: ProgramConfig; previous: unknown; changes: Change[] }
  | { kind: "unchanged"; name: string; id: string; version: number };

export interface ProgramPlan {
  steps: Step[];
  // Saved programs that no definition matches. They are left as they are, never deleted.
  untouched: { id: string; name: string }[];
}

// Every setting as a path and its value, so two programs can be compared one setting at a time. A list
// counts as one value.
function settings(value: unknown, path = "", out = new Map<string, string>()): Map<string, string> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, v] of Object.entries(value)) settings(v, path ? `${path}.${key}` : key, out);
  } else {
    out.set(path, JSON.stringify(value));
  }
  return out;
}

export function changesBetween(from: ProgramConfig, to: ProgramConfig): Change[] {
  const a = settings(from);
  const b = settings(to);
  const paths = [...new Set([...a.keys(), ...b.keys()])].sort();
  return paths
    .filter((p) => a.get(p) !== b.get(p))
    .map((p) => ({ path: p, from: a.has(p) ? JSON.parse(a.get(p)!) : undefined, to: b.has(p) ? JSON.parse(b.get(p)!) : undefined }));
}

export function planPrograms(definitions: ProgramDefinition[], saved: SavedProgram[]): ProgramPlan {
  const names = new Set<string>();
  for (const d of definitions) {
    const name = d.config.programName;
    const check = programConfigSchema.safeParse(d.config);
    if (!check.success) throw new Error(`${name}: the settings are not valid: ${check.error.issues.map((i) => i.path.join(".")).join(", ")}`);
    if (names.has(name)) throw new Error(`Two definitions are named "${name}".`);
    names.add(name);
  }
  const matched = new Set<string>();
  const steps: Step[] = definitions.map((d) => {
    const config = programConfigSchema.parse(d.config);
    const name = config.programName;
    const candidates = saved.filter((p) => p.name === name || (d.previousNames ?? []).includes(p.name));
    if (candidates.length > 1) {
      throw new Error(`${name}: ${candidates.length} programs on the site match (${candidates.map((p) => p.name).join(", ")}). Resolve it on the Programs page first.`);
    }
    const current = candidates[0];
    if (!current) return { kind: "create", name, config };
    if (matched.has(current.id)) throw new Error(`${current.name} on the site matches two definitions.`);
    matched.add(current.id);
    const changes = changesBetween(readConfig(current.config), config);
    // The name column follows the settings' name; list it when only the column is out of step.
    if (current.name !== name && !changes.some((c) => c.path === "programName")) changes.unshift({ path: "programName", from: current.name, to: name });
    return changes.length
      ? { kind: "update", name, id: current.id, version: current.version, config, previous: current.config, changes }
      : { kind: "unchanged", name, id: current.id, version: current.version };
  });
  const untouched = saved.filter((p) => !matched.has(p.id)).map((p) => ({ id: p.id, name: p.name }));
  return { steps, untouched };
}
