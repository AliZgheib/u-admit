import { sql } from "drizzle-orm";
import { bigserial, boolean, check, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import type { ProgramConfig } from "../config/program-config.js";
import type { Evaluation, Facts } from "../rules/types.js";

// Staff accounts live in the sign-in provider. The tables below store its user id as text.

export const programs = pgTable("programs", {
  id: uuid("id").primaryKey().defaultRandom(),
  // The university this program belongs to: a Clerk organization id. Everything else is scoped through it.
  orgId: text("org_id").notNull(),
  name: text("name").notNull(),
  config: jsonb("config").$type<ProgramConfig>().notNull(),
  version: integer("version").notNull().default(1),
  updatedBy: text("updated_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const applications = pgTable("applications", {
  id: uuid("id").primaryKey().defaultRandom(),
  programId: uuid("program_id").notNull().references(() => programs.id),
  applicantName: text("applicant_name").notNull(),
  // Required, as "Winter 2027", "Summer 2027" or "Fall 2027". The year range is checked by the server.
  intake: text("intake").notNull(),
  // draft: documents being added. in_review: ready for the reviewer. decided: outcome recorded.
  status: text("status").notNull().default("draft"),
  // Facts confirmed by staff from the documents. The rules engine reads only this.
  facts: jsonb("facts").$type<Facts>().notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [check("applications_intake_format", sql`${t.intake} ~ '^(Winter|Summer|Fall) [0-9]{4}$'`)]);

export const documents = pgTable("documents", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  filename: text("filename").notNull(),
  storageKey: text("storage_key").notNull(), // where the file lives: "postgres" for now, an object key once a bucket is added
  contentB64: text("content_b64"), // the file, base64, while storageKey is "postgres". Never selected in list queries
  contentType: text("content_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  extracted: jsonb("extracted"), // what the extractor read, before staff confirmed it
  confirmed: boolean("confirmed").notNull().default(false),
  uploadedBy: text("uploaded_by").notNull(),
  uploadedAt: timestamp("uploaded_at", { withTimezone: true }).notNull().defaultNow(),
});

// Every evaluation is kept, with the settings and facts it used, so a result can be reproduced
// and an updated application can be compared with its earlier evaluation.
export const evaluations = pgTable("evaluations", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  programVersion: integer("program_version").notNull(),
  configSnapshot: jsonb("config_snapshot").$type<ProgramConfig>().notNull(),
  factsSnapshot: jsonb("facts_snapshot").$type<Facts>().notNull(),
  result: jsonb("result").$type<Evaluation>().notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// The reviewer's decision. The tool never writes this.
export const decisions = pgTable("decisions", {
  id: uuid("id").primaryKey().defaultRandom(),
  applicationId: uuid("application_id").notNull().references(() => applications.id, { onDelete: "cascade" }),
  evaluationId: uuid("evaluation_id").references(() => evaluations.id),
  outcome: text("outcome").notNull(), // admit | admit_conditionally | request_documents | do_not_admit
  note: text("note"),
  decidedBy: text("decided_by").notNull(),
  decidedAt: timestamp("decided_at", { withTimezone: true }).notNull().defaultNow(),
});

// For each requirement, did the reviewer agree with what the tool showed? This is the measured evidence.
export const reviewerFeedback = pgTable("reviewer_feedback", {
  id: uuid("id").primaryKey().defaultRandom(),
  evaluationId: uuid("evaluation_id").notNull().references(() => evaluations.id, { onDelete: "cascade" }),
  ruleId: text("rule_id").notNull(),
  agreed: boolean("agreed").notNull(),
  givenBy: text("given_by").notNull(),
  givenAt: timestamp("given_at", { withTimezone: true }).notNull().defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  actor: text("actor").notNull(),
  action: text("action").notNull(),
  entity: text("entity").notNull(),
  entityId: text("entity_id"),
  detail: jsonb("detail"),
});
