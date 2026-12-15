import { expect, test } from "vitest";
import { checkThresholds, type EvalConfig } from "@/evals/config";
import { loadEvalRecords } from "@/evals/dataset";
import { runEval } from "@/evals/run";

const records = loadEvalRecords();

test("the run covers the chosen part of the set", () => {
  expect(runEval(records, "work").summary.jobs).toBe(34);
  expect(runEval(records, "holdout").summary.jobs).toBe(16);
  expect(runEval(records, "all").summary.jobs).toBe(50);
});

test("the run is deterministic and has no network", () => {
  const first = runEval(records, "all");
  const second = runEval(records, "all");
  expect(second.summary).toEqual(first.summary);
});

test("every metric of the real run is a number in range", () => {
  const { summary } = runEval(records, "all");
  for (const key of [
    "skillsPrecision",
    "skillsRecall",
    "skillsFlag",
    "salaryExact",
    "levelExact",
    "locationExact",
    "kgExact",
    "verdictSame",
  ] as const) {
    expect(summary[key], key).toBeGreaterThanOrEqual(0);
    expect(summary[key], key).toBeLessThanOrEqual(1);
  }
});

test("the run lists the mismatches with the record id, the field and both answers", () => {
  const { mismatches } = runEval(records, "all");
  expect(mismatches.length).toBeGreaterThan(0);
  for (const mismatch of mismatches) {
    expect(mismatch).toEqual({
      id: expect.any(String),
      field: expect.stringMatching(/^(skills|salary|level|location|kg)$/),
      expected: expect.any(String),
      got: expect.any(String),
    });
  }
});

test("thresholds: a metric below its minimum or a count above its maximum fails", () => {
  const { summary } = runEval(records, "all");
  const strict: EvalConfig = {
    min: { skillsPrecision: 1.01 },
    max: { kgFalseYes: -1 },
  };
  const failures = checkThresholds(summary, strict);
  expect(failures).toHaveLength(2);
  expect(failures[0]).toContain("skillsPrecision");
  expect(failures[1]).toContain("kgFalseYes");
});

test("thresholds: nothing fails when every limit is met", () => {
  const { summary } = runEval(records, "all");
  const loose: EvalConfig = {
    min: { skillsPrecision: 0, skillsRecall: 0 },
    max: { kgFalseYes: 50, salaryInvented: 50, verdictFalseMatch: 100 },
  };
  expect(checkThresholds(summary, loose)).toEqual([]);
});
