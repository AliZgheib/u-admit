import { z } from "zod";
import { DOC_TYPES, TEST_INFO } from "../config/program-config.js";
import type { Facts } from "./types.js";

const course = z.object({
  code: z.string().min(1),
  title: z.string().min(1),
  percent: z.number().min(0).max(100).nullable(),
  status: z.enum(["completed", "failed", "withdrawn", "in_progress"]),
  term: z.string().optional(),
  credits: z.number().min(0).optional(),
  year: z.number().int().min(1).max(8).optional(),
});

const english = z.object({
  test: z.enum(["ielts", "toefl", "toefl_2026", "duolingo", "pearson", "tef", "tcf", "delf"]),
  overall: z.number().min(0),
  bands: z
    .object({
      listening: z.number().min(0),
      reading: z.number().min(0),
      writing: z.number().min(0),
      speaking: z.number().min(0),
    })
    .optional(),
  testDate: z.string(),
  sourceDocId: z.string().uuid().optional(),
}).refine((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.testDate) || (r.testDate === "" && TEST_INFO[r.test].neverExpires), {
  path: ["testDate"],
  message: "Enter the test date (a diploma that never expires, such as DELF, may leave it empty)",
});

export const factsSchema: z.ZodType<Facts> = z.object({
  documents: z.array(z.enum(DOC_TYPES)),
  degree: z
    .object({
      title: z.string().min(1),
      field: z.string().min(1),
      programYears: z.number().int().min(1).max(10).optional(),
      level: z.enum(["bachelor", "master", "doctorate"]).optional(),
      country: z.string().min(1).optional(),
      awardedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      sourceDocId: z.string().uuid().optional(),
    })
    .optional(),
  transcript: z
    .object({
      average: z
        .object({ value: z.number().min(0).max(100), scale: z.enum(["percent", "gpa4"]) })
        .optional(),
      lastYearsAverage: z.number().min(0).max(100).optional(),
      courses: z.array(course),
      sourceDocId: z.string().uuid().optional(),
    })
    .optional(),
  english: z.array(english),
  statement: z.object({ wordCount: z.number().int().min(0).optional() }).optional(),
  letters: z.array(z.object({})),
  intake: z.string().optional(),
  documentNames: z
    .array(z.object({ type: z.enum(DOC_TYPES), filename: z.string(), holderName: z.string().nullable(), status: z.enum(["match", "mismatch", "unknown"]) }))
    .optional(),
});

export const emptyFacts = (): Facts => ({ documents: [], english: [], letters: [] });
