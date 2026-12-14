import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { DocType } from "./config/program-config.js";

// Reads one uploaded document and proposes facts. Nothing here is saved as a fact:
// staff review the proposal and confirm it before the rules engine sees it.

const transcriptSchema = z.object({
  average: z.object({ value: z.number(), scale: z.enum(["percent", "gpa4"]) }).nullable(),
  courses: z.array(
    z.object({
      code: z.string(),
      title: z.string(),
      percent: z.number().nullable(),
      status: z.enum(["completed", "failed", "withdrawn", "in_progress"]),
      term: z.string().nullable(),
      credits: z.number().nullable(),
      year: z.number().nullable(),
    }),
  ),
  holderName: z.string().nullable(),
});

const languageSchema = <T extends [string, ...string[]]>(tests: T) => z.object({
  test: z.enum(tests),
  overall: z.number(),
  listening: z.number().nullable(),
  reading: z.number().nullable(),
  writing: z.number().nullable(),
  speaking: z.number().nullable(),
  testDate: z.string().nullable(),
  holderName: z.string().nullable(),
});
const englishSchema = languageSchema(["ielts", "toefl", "toefl_2026", "duolingo", "pearson"]);
const frenchSchema = languageSchema(["tef", "tcf", "delf"]);

const degreeSchema = z.object({
  title: z.string(),
  field: z.string(),
  programYears: z.number().nullable(),
  level: z.enum(["bachelor", "master", "doctorate"]).nullable(),
  country: z.string().nullable(),
  awardedOn: z.string().nullable(),
  holderName: z.string().nullable(),
});

export const EXTRACTABLE: Partial<Record<DocType, z.ZodType>> = {
  transcript: transcriptSchema,
  english_test: englishSchema,
  french_test: frenchSchema,
  degree_certificate: degreeSchema,
};

const RULES = `You read one admission document and report only what it states.
- Copy values exactly as written. Never guess, infer or fill a gap. When something is not stated, use null.
- Do not judge the applicant or say whether requirements are met.`;

const NAME_LINE = `\nholderName: the full name of the person the document was issued to, exactly as printed. Use null if no name is shown.`;

const TASKS: Partial<Record<DocType, string>> = {
  transcript: `This is an academic transcript. List every course attempt, one entry per line of the transcript. A course taken twice appears twice.
- percent: the numeric grade only when the transcript shows a percentage. If it shows only a letter or a GPA value for that course, use null.
- status: "failed" for a failing grade, "withdrawn" for W or similar, "in_progress" when there is no final grade yet, otherwise "completed".
- average: the overall or cumulative average the transcript states. scale is "percent" when given as a percentage, "gpa4" when given as a GPA out of 4.0. Use null when no overall figure is stated.
- term: the term or year if shown, otherwise null.
- credits: the course's credit, unit or hour value when the transcript shows one, otherwise null.
- year: the year of study the course belongs to, 1 for the first year, when the transcript shows it: from year headings, or from semester numbers (semesters 1 and 2 are year 1, 3 and 4 are year 2, and so on), or from dated terms counted in academic years from the first term. Use null when it is not clear.${NAME_LINE}`,
  english_test: `This is an English test report. test is ielts, toefl, toefl_2026, duolingo or pearson (Pearson PTE Academic). overall is the overall score.
listening, reading, writing and speaking are the four part scores when the report lists them, otherwise null.
For a TOEFL iBT report: test is toefl when the scores are on the 0 to 120 scale (parts out of 30), and toefl_2026 when they are on the 1 to 6 scale. A 1 to 6 report may also print a comparable 0 to 120 total; for toefl_2026 give only the 1 to 6 scores.
A Duolingo report gives Literacy, Comprehension, Conversation and Production subscores. Those are different measures, not these four parts, so for Duolingo use null for all four.
testDate is the test date as YYYY-MM-DD, or null if it is not shown.${NAME_LINE}`,
  french_test: `This is a French test report or diploma. test is tef (TEF Canada), tcf (TCF Canada) or delf (a DELF or DALF diploma).
A French report states levels on the European scale (A1 to C2). Give every score as a number for the level: A1 = 1, A2 = 2, B1 = 3, B2 = 4, C1 = 5, C2 = 6.
For tef and tcf, overall is the overall level and listening, reading, writing and speaking are the levels for those four parts, otherwise null.
A DELF or DALF diploma gives one level, so use it as overall (DELF B2 = 4, DALF C1 = 5) and null for the four parts.
testDate is the test date as YYYY-MM-DD, or null if it is not shown.${NAME_LINE}`,
  degree_certificate: `This is a degree certificate or diploma. title is the degree name as written. field is the subject or major as written (an empty string if none is shown).
programYears is the length of the program only if the document states it, otherwise null.
level is bachelor, master or doctorate only when the degree name says which (for example Bachelor of Science, BSc, Master of Science, MSc, MBA, Doctor of Philosophy, PhD), otherwise null.
country is the country of the institution that awarded the degree, only if the document states it, otherwise null.
awardedOn is the date the degree was awarded or conferred as YYYY-MM-DD, only if the full date is shown, otherwise null.${NAME_LINE}`,
};

export class ExtractError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function extractFromDocument(type: DocType, contentType: string, base64: string): Promise<unknown> {
  const schema = EXTRACTABLE[type];
  const task = TASKS[type];
  if (!schema || !task) throw new ExtractError(400, "This document type is not read automatically.");
  if (!process.env.ANTHROPIC_API_KEY) throw new ExtractError(503, "Reading documents is not set up: ANTHROPIC_API_KEY is missing on the server.");

  const client = new Anthropic();
  const source =
    contentType === "application/pdf"
      ? ({ type: "document", source: { type: "base64", media_type: "application/pdf", data: base64 } } as const)
      : ({
          type: "image",
          source: { type: "base64", media_type: contentType as "image/png" | "image/jpeg" | "image/webp", data: base64 },
        } as const);

  try {
    const response = await client.messages.parse({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      system: RULES,
      messages: [{ role: "user", content: [source, { type: "text", text: task }] }],
      output_config: { format: zodOutputFormat(schema) },
    });
    if (response.stop_reason === "refusal") throw new ExtractError(422, "The model declined to read this document.");
    if (response.stop_reason === "max_tokens") throw new ExtractError(422, "This document is too long to read in one pass.");
    if (response.parsed_output == null) throw new ExtractError(422, "The document could not be read into the expected fields.");
    return response.parsed_output;
  } catch (e) {
    if (e instanceof ExtractError) throw e;
    if (e instanceof Anthropic.AuthenticationError) throw new ExtractError(503, "The server's Anthropic API key was rejected.");
    if (e instanceof Anthropic.RateLimitError) throw new ExtractError(429, "The reading service is busy. Try again in a minute.");
    if (e instanceof Anthropic.BadRequestError) throw new ExtractError(422, "The file could not be read. Check that it is a clear PDF or image.");
    throw e;
  }
}
