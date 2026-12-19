import { readFileSync } from "node:fs";
import { z } from "zod";
import type { EvalSummary } from "./metrics";

export type RatioMetric =
  | "skillsPrecision"
  | "skillsRecall"
  | "skillsFlag"
  | "salaryExact"
  | "levelExact"
  | "locationExact"
  | "formatExact"
  | "kgExact"
  | "verdictSame";

export type CountMetric = "salaryInvented" | "kgFalseYes" | "verdictFalseMatch";

export type EvalThresholds = {
  min: Partial<Record<RatioMetric, number>>;
  max: Partial<Record<CountMetric, number>>;
};

export type EvalConfig = EvalThresholds & {
  ru?: EvalThresholds;
};

const minSchema = z
  .object({
    skillsPrecision: z.number().optional(),
    skillsRecall: z.number().optional(),
    skillsFlag: z.number().optional(),
    salaryExact: z.number().optional(),
    levelExact: z.number().optional(),
    locationExact: z.number().optional(),
    formatExact: z.number().optional(),
    kgExact: z.number().optional(),
    verdictSame: z.number().optional(),
  })
  .default({});

const maxSchema = z
  .object({
    salaryInvented: z.number().optional(),
    kgFalseYes: z.number().optional(),
    verdictFalseMatch: z.number().optional(),
  })
  .default({});

const configSchema = z.object({
  min: minSchema,
  max: maxSchema,
  ru: z
    .object({
      min: minSchema,
      max: maxSchema,
    })
    .optional(),
});

export function loadEvalConfig(path = "evals/config.json"): EvalConfig {
  const json: unknown = JSON.parse(readFileSync(path, "utf8"));
  return configSchema.parse(json);
}

export function checkThresholds(summary: EvalSummary, config: EvalThresholds): string[] {
  const failures: string[] = [];
  for (const [metric, limit] of Object.entries(config.min)) {
    if (limit === undefined) continue;
    const value = summary[metric as RatioMetric];
    if (value < limit) {
      failures.push(`${metric} is ${value}, below the minimum ${limit}`);
    }
  }
  for (const [metric, limit] of Object.entries(config.max)) {
    if (limit === undefined) continue;
    const value = summary[metric as CountMetric];
    if (value > limit) {
      failures.push(`${metric} is ${value}, above the maximum ${limit}`);
    }
  }
  return failures;
}
