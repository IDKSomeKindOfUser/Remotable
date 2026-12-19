import { readFileSync } from "node:fs";
import { z } from "zod";

const skillsSchema = z.object({
  required: z.array(z.string()),
  preferred: z.array(z.string()),
  outsideCatalog: z.array(z.string()),
});

const salarySchema = z
  .object({
    min: z.number().nullable(),
    max: z.number().nullable(),
    currency: z.string(),
    period: z.string(),
  })
  .nullable();

const locationSchema = z.object({
  kind: z.enum(["worldwide", "countries", "regions", "unknown"]),
  countries: z.array(z.string()),
  regions: z.array(z.string()),
});

const expectedSchema = z.object({
  skills: skillsSchema,
  salary: salarySchema,
  level: z.array(z.string()),
  location: locationSchema,
  usOnly: z.boolean(),
  workFormat: z.enum(["remote", "hybrid", "office", "unknown"]).optional(),
  city: z.string().nullable().optional(),
});

const recordSchema = z.object({
  id: z.string(),
  part: z.enum(["work", "holdout"]),
  source: z.string(),
  url: z.string(),
  input: z.object({
    title: z.string(),
    company: z.string(),
    description: z.string(),
    meta: z.record(z.string(), z.unknown()),
  }),
  raw: z.unknown(),
  expected: expectedSchema,
  notes: z.string().optional(),
});

export type EvalRecord = z.infer<typeof recordSchema>;
export type ExpectedLocation = z.infer<typeof locationSchema>;
export type ExpectedSkills = z.infer<typeof skillsSchema>;
export type ExpectedSalary = z.infer<typeof salarySchema>;

const fileSchema = z.object({
  version: z.number(),
  jobs: z.array(recordSchema),
});

/** Reads and validates the labeled eval set relative to the process working directory. */
export function loadEvalRecords(path = "evals/jobs.json"): EvalRecord[] {
  const json: unknown = JSON.parse(readFileSync(path, "utf8"));
  return fileSchema.parse(json).jobs;
}
