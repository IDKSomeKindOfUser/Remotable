import type { FoundSkill } from "@/skills/extract";
import { normalizeSkill } from "@/skills/normalize";
import type { JobLocation } from "./job";

export type Verdict = "fit" | "maybe" | "no";

export type VerdictResult = {
  verdict: Verdict;
  countryBlocked: boolean;
  matched: string[];
  missingRequired: string[];
  missingOptional: string[];
};

const REQUIRED_WEIGHT = 2;
const OPTIONAL_WEIGHT = 1;

const FIT_NUMERATOR = 3;
const FIT_DENOMINATOR = 4;
const MAYBE_NUMERATOR = 2;
const MAYBE_DENOMINATOR = 5;

const MAX_MISSING_REQUIRED = 1;
const MIN_FIT_MATCHED = 3;
const MIN_FIT_CORE = 2;

/** Skills found in almost every job. They count toward coverage, but a fit also needs core skills. */
const BASIC_SKILLS = new Set(["Git", "REST", "Linux", "CI/CD", "HTML", "CSS", "SQL", "Figma"]);

function isCountryBlocked(location: JobLocation, country: string): boolean {
  return location.kind === "countries" && !location.countries.includes(country);
}

function weightOf(skill: FoundSkill): number {
  return skill.required ? REQUIRED_WEIGHT : OPTIONAL_WEIGHT;
}

/**
 * Judges how well a job fits the user.
 *
 * The verdict is "no" when the job accepts only certain countries and the
 * user's country is not among them, and "maybe" when the job has no found
 * skills. Otherwise the matched skills are weighed: a required skill weighs 2,
 * an optional one 1. Coverage of 75% or more with at most one missing required
 * skill and at least three matched skills, two of them not basic ones like Git
 * or HTML, is "fit". Coverage of 40% or more is "maybe", anything less is "no".
 * Ratios are compared in integers to avoid float rounding. The lists are
 * filled in every case, in the job's skill order, even when the country
 * blocks the job.
 */
export function judgeJob(
  job: { location: JobLocation; skills: FoundSkill[] },
  user: { country: string; skills: string[] },
): VerdictResult {
  const userSkills = new Set<string>();

  for (const raw of user.skills) {
    const name = normalizeSkill(raw);
    if (name !== null) userSkills.add(name);
  }

  const matched: string[] = [];
  const missingRequired: string[] = [];
  const missingOptional: string[] = [];
  let covered = 0;
  let total = 0;

  for (const skill of job.skills) {
    const weight = weightOf(skill);
    total += weight;

    if (userSkills.has(skill.name)) {
      matched.push(skill.name);
      covered += weight;
    } else if (skill.required) {
      missingRequired.push(skill.name);
    } else {
      missingOptional.push(skill.name);
    }
  }

  const countryBlocked = isCountryBlocked(job.location, user.country);

  return {
    verdict: chooseVerdict(
      countryBlocked,
      job.skills.length,
      covered,
      total,
      missingRequired.length,
      matched,
    ),
    countryBlocked,
    matched,
    missingRequired,
    missingOptional,
  };
}

function chooseVerdict(
  countryBlocked: boolean,
  skillCount: number,
  covered: number,
  total: number,
  missingRequired: number,
  matched: string[],
): Verdict {
  if (countryBlocked) return "no";
  if (skillCount === 0) return "maybe";

  const fitEnough = covered * FIT_DENOMINATOR >= FIT_NUMERATOR * total;
  const core = matched.filter((name) => !BASIC_SKILLS.has(name)).length;
  const fitAllowed =
    missingRequired <= MAX_MISSING_REQUIRED &&
    matched.length >= MIN_FIT_MATCHED &&
    core >= MIN_FIT_CORE;
  if (fitEnough && fitAllowed) return "fit";

  const maybeEnough = covered * MAYBE_DENOMINATOR >= MAYBE_NUMERATOR * total;
  return maybeEnough ? "maybe" : "no";
}
