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
  | "kgExact"
  | "verdictSame";

export type CountMetric = "salaryInvented" | "kgFalseYes" | "verdictFalseMatch";

export type EvalConfig = {
  min: Partial<Record<RatioMetric, number>>;
  max: Partial<Record<CountMetric, number>>;
};

const configSchema = z.object({
  min: z
    .object({
      skillsPrecision: z.number().optional(),
      skillsRecall: z.number().optional(),
      skillsFlag: z.number().optional(),
      salaryExact: z.number().optional(),
      levelExact: z.number().optional(),
      locationExact: z.number().optional(),
      kgExact: z.number().optional(),
      verdictSame: z.number().optional(),
    })
    .default({}),
  max: z
    .object({
      salaryInvented: z.number().optional(),
      kgFalseYes: z.number().optional(),
      verdictFalseMatch: z.number().optional(),
    })
    .default({}),
});

export function loadEvalConfig(path = "evals/config.json"): EvalConfig {
  const json: unknown = JSON.parse(readFileSync(path, "utf8"));
  return configSchema.parse(json);
}

export function checkThresholds(summary: EvalSummary, config: EvalConfig): string[] {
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
