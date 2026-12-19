import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { checkThresholds, loadEvalConfig } from "@/evals/config";
import { loadEvalRecords } from "@/evals/dataset";
import type { EvalSummary } from "@/evals/metrics";
import { type EvalRun, type MismatchField, runEval } from "@/evals/run";

const args = process.argv.slice(2);
const part: "work" | "holdout" | "all" = args.includes("--all")
  ? "all"
  : args.includes("--holdout")
    ? "holdout"
    : "work";
const ru = args.includes("--ru");
const check = args.includes("--check");

const records = ru ? loadEvalRecords("evals/jobs-ru.json") : loadEvalRecords();
const run: EvalRun = runEval(records, part, !ru);

console.log(`Part: ${part} (${run.summary.jobs} jobs)`);

const ratioKeys: (keyof EvalSummary)[] = [
  "skillsPrecision",
  "skillsRecall",
  "skillsFlag",
  "salaryExact",
  "levelExact",
  "locationExact",
  "formatExact",
  "kgExact",
  ...(ru ? [] : (["verdictSame"] as const)),
];
const countKeys: (keyof EvalSummary)[] = ru
  ? ["salaryInvented", "kgFalseYes"]
  : ["salaryInvented", "kgFalseYes", "verdictFalseMatch"];

console.table([
  ...ratioKeys.map((key) => ({
    metric: key,
    value: `${((run.summary[key] as number) * 100).toFixed(1)}%`,
  })),
  ...countKeys.map((key) => ({ metric: key, value: run.summary[key] })),
]);

function topSkills(kind: "missing" | "extra"): [string, number][] {
  const counts = new Map<string, number>();
  for (const { score } of run.scores) {
    for (const name of score.skills[kind]) {
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
}

for (const kind of ["missing", "extra"] as const) {
  const top = topSkills(kind);
  console.log(`\nTop 10 ${kind} skills:`);
  if (top.length === 0) console.log("  none");
  for (const [name, count] of top) console.log(`  ${name}: ${count}`);
}

const fields: MismatchField[] = ["skills", "salary", "level", "location", "kg"];
console.log("\nMismatches:");
for (const field of fields) {
  const entries = run.mismatches.filter((mismatch) => mismatch.field === field);
  if (entries.length === 0) continue;
  console.log(`\n${field} (${entries.length}):`);
  for (const mismatch of entries) {
    console.log(`${mismatch.id} | ${mismatch.expected} | ${mismatch.got}`);
  }
}

if (check) {
  const config = loadEvalConfig();
  const thresholds = ru ? (config.ru ?? { min: {}, max: {} }) : config;
  const failures = checkThresholds(run.summary, thresholds);
  if (failures.length === 0) {
    console.log("\nThresholds: all met");
  } else {
    console.log("\nThresholds failed:");
    for (const failure of failures) console.log(`  ${failure}`);
    process.exitCode = 1;
  }
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

const now = new Date();
const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
const payload = {
  part,
  jobs: run.summary.jobs,
  summary: run.summary,
  mismatches: run.mismatches,
};
const json = `${JSON.stringify(payload, null, 2)}\n`;
const dir = "evals/results";
mkdirSync(dir, { recursive: true });
if (ru) {
  writeFileSync(join(dir, "latest-ru.json"), json);
  writeFileSync(join(dir, `${stamp}-${part}-ru.json`), json);
} else {
  writeFileSync(join(dir, "latest.json"), json);
  writeFileSync(join(dir, `${stamp}-${part}.json`), json);
}
