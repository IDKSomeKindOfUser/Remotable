import { workFormatOf } from "@/jobs/job";
import { extractSkills } from "@/skills/extract";
import { parseRaw } from "@/sources/parse-raw";
import type { EvalRecord, ExpectedLocation } from "./dataset";
import {
  type EvalSummary,
  type ExpectedAnswer,
  type JobScore,
  locationCountries,
  type ProgramAnswer,
  scoreJob,
  summarize,
} from "./metrics";

export type MismatchField = "skills" | "salary" | "level" | "location" | "kg";

export type Mismatch = {
  id: string;
  field: MismatchField;
  expected: string;
  got: string;
};

export type EvalRun = {
  summary: EvalSummary;
  scores: { id: string; score: JobScore }[];
  mismatches: Mismatch[];
  /** Answers that could not be used and were scored as empty. */
  broken: number;
};

/** Gives the answer to score for a record, or null when it is broken. */
export type AnswerFor = (record: EvalRecord, rules: ProgramAnswer) => ProgramAnswer | null;

const EMPTY_ANSWER: ProgramAnswer = {
  skills: [],
  salary: null,
  level: [],
  location: { kind: "unknown" },
};

function renderSkills(skills: string[]): string {
  return [...skills].sort().join(", ");
}

function renderSalary(salary: ExpectedAnswer["salary"]): string {
  if (salary === null) return "none";
  const min = salary.min === null ? "?" : String(salary.min);
  const max = salary.max === null ? "?" : String(salary.max);
  return `${min}-${max} ${salary.currency}/${salary.period}`;
}

function renderLevel(level: string[]): string {
  return level.join(", ");
}

function renderCountries(location: ExpectedLocation | ProgramAnswer["location"]): string {
  if (location.kind === "worldwide") return "worldwide";
  if (location.kind === "unknown") return "unknown";
  const countries = locationCountries(location);
  const shown = countries.slice(0, 6).join(", ");
  return `${countries.length} countries${shown ? `: ${shown}` : ""}`;
}

function mismatchesFor(
  record: EvalRecord,
  answer: ExpectedAnswer,
  got: ProgramAnswer,
  score: JobScore,
): Mismatch[] {
  const result: Mismatch[] = [];
  const { skills, salary, level, location } = score;

  if (
    skills.missing.length > 0 ||
    skills.extra.length > 0 ||
    skills.flagRight !== skills.flagTotal
  ) {
    const expectedNames = [
      ...answer.skills.required.map((name) => `${name}*`),
      ...answer.skills.preferred,
    ].sort();
    result.push({
      id: record.id,
      field: "skills",
      expected: expectedNames.join(", "),
      got: renderSkills(got.skills.map((skill) => skill.name)),
    });
  }
  if (!salary.exact) {
    result.push({
      id: record.id,
      field: "salary",
      expected: renderSalary(answer.salary),
      got: renderSalary(got.salary),
    });
  }
  if (!level.exact) {
    result.push({
      id: record.id,
      field: "level",
      expected: renderLevel(answer.level),
      got: renderLevel(got.level),
    });
  }
  if (!location.exact) {
    result.push({
      id: record.id,
      field: "location",
      expected: renderCountries(answer.location),
      got: renderCountries(got.location),
    });
  }
  if (location.kgExpected !== location.kgGot) {
    result.push({
      id: record.id,
      field: "kg",
      expected: location.kgExpected,
      got: location.kgGot,
    });
  }
  return result;
}

export function runEval(
  records: EvalRecord[],
  part: "work" | "holdout" | "all",
  scoreVerdict = true,
): EvalRun {
  return runEvalWith(records, part, (_record, rules) => rules, scoreVerdict);
}

/** Scores answers from any parser; the rules' own answer is passed in for hybrids. */
export function runEvalWith(
  records: EvalRecord[],
  part: "work" | "holdout" | "all",
  answerFor: AnswerFor,
  scoreVerdict = true,
): EvalRun {
  const chosen = part === "all" ? records : records.filter((record) => record.part === part);
  const scores: { id: string; score: JobScore }[] = [];
  const mismatches: Mismatch[] = [];
  let broken = 0;

  for (const record of chosen) {
    const job = parseRaw(record.source, record.raw);
    if (job === null) {
      throw new Error(`Record ${record.id} (${record.source}) could not be parsed`);
    }
    const rules: ProgramAnswer = {
      skills: extractSkills(job.title, job.description),
      salary: job.salary,
      level: job.seniority,
      location: job.location,
      workFormat: workFormatOf(job),
      city: job.city ?? null,
    };
    const given = answerFor(record, rules);
    if (given === null) broken += 1;
    const answer = given ?? EMPTY_ANSWER;
    const score = scoreJob(record.expected, answer, scoreVerdict);
    scores.push({ id: record.id, score });
    mismatches.push(...mismatchesFor(record, record.expected, answer, score));
  }

  return {
    summary: summarize(scores.map((entry) => entry.score)),
    scores,
    mismatches,
    broken,
  };
}
