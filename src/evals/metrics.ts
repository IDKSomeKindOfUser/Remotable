import type { Job, JobLocation, WorkFormat } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { judgeJob } from "@/jobs/verdict";
import type { FoundSkill } from "@/skills/extract";
import type { ExpectedLocation, ExpectedSalary, ExpectedSkills } from "./dataset";

export type ExpectedAnswer = {
  skills: ExpectedSkills;
  salary: ExpectedSalary;
  level: string[];
  location: ExpectedLocation;
  usOnly: boolean;
  workFormat?: WorkFormat;
  city?: string | null;
};

export type ProgramAnswer = {
  skills: FoundSkill[];
  salary: Job["salary"];
  level: string[];
  location: JobLocation;
  workFormat?: WorkFormat;
  city?: string | null;
};

export type KgAnswer = "yes" | "no" | "unclear";

export type SkillScore = {
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  flagRight: number;
  flagTotal: number;
  missing: string[];
  extra: string[];
};

export type SalaryScore = { exact: boolean; invented: boolean };
export type LevelScore = { exact: boolean };
export type LocationScore = { exact: boolean; kgExpected: KgAnswer; kgGot: KgAnswer };
export type FormatScore = { exact: boolean };

export type VerdictScore = {
  profile: "js" | "python";
  expected: "fit" | "maybe" | "no";
  got: "fit" | "maybe" | "no";
};

export type JobScore = {
  skills: SkillScore;
  salary: SalaryScore;
  level: LevelScore;
  location: LocationScore;
  format: FormatScore;
  verdicts: VerdictScore[];
};

export type EvalSummary = {
  jobs: number;
  skillsPrecision: number;
  skillsRecall: number;
  skillsFlag: number;
  salaryExact: number;
  salaryInvented: number;
  levelExact: number;
  locationExact: number;
  formatExact: number;
  kgExact: number;
  kgFalseYes: number;
  verdictSame: number;
  verdictFalseMatch: number;
};

const PROFILES: { profile: "js" | "python"; skills: string[] }[] = [
  { profile: "js", skills: ["JavaScript", "TypeScript", "React"] },
  { profile: "python", skills: ["Python", "Django", "SQL"] },
];

const USER_COUNTRY = "KG";

/** Countries of a location, expanding named regions with the places table. */
export function locationCountries(location: ExpectedLocation | JobLocation): string[] {
  const codes = new Set<string>();
  if (location.kind === "countries") {
    for (const code of location.countries) codes.add(code);
  }
  if ("regions" in location) {
    for (const region of location.regions) {
      for (const code of countriesIn(region)) codes.add(code);
    }
  }
  return [...codes].sort();
}

/** Whether a candidate in Kyrgyzstan can apply: yes, no or unclear. */
export function kgAccess(location: ExpectedLocation | JobLocation): KgAnswer {
  if (location.kind === "worldwide") return "yes";
  if (location.kind === "unknown") return "unclear";
  return locationCountries(location).includes(USER_COUNTRY) ? "yes" : "no";
}

function scoreSkills(expected: ExpectedSkills, got: FoundSkill[]): SkillScore {
  const expectedRequired = new Set(expected.required);
  const expectedNames = new Set([...expected.required, ...expected.preferred]);
  const gotNames = new Set(got.map((skill) => skill.name));

  let truePositive = 0;
  let falsePositive = 0;
  let falseNegative = 0;
  const missing: string[] = [];
  const extra: string[] = [];
  let flagRight = 0;
  let flagTotal = 0;

  for (const name of expectedNames) {
    if (gotNames.has(name)) {
      truePositive += 1;
    } else {
      falseNegative += 1;
      missing.push(name);
    }
  }
  for (const name of gotNames) {
    if (!expectedNames.has(name)) {
      falsePositive += 1;
      extra.push(name);
    }
  }
  for (const skill of got) {
    if (!expectedNames.has(skill.name)) continue;
    flagTotal += 1;
    if (skill.required === expectedRequired.has(skill.name)) flagRight += 1;
  }

  return {
    truePositive,
    falsePositive,
    falseNegative,
    flagRight,
    flagTotal,
    missing: missing.sort(),
    extra: extra.sort(),
  };
}

function scoreSalary(expected: ExpectedSalary, got: Job["salary"]): SalaryScore {
  if (expected === null && got === null) return { exact: true, invented: false };
  if (expected === null) return { exact: false, invented: true };
  if (got === null) return { exact: false, invented: false };
  const exact =
    expected.min === got.min &&
    expected.max === got.max &&
    expected.currency === got.currency &&
    expected.period === got.period;
  return { exact, invented: false };
}

function sameSet(a: string[], b: string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  if (left.size !== right.size) return false;
  for (const item of left) if (!right.has(item)) return false;
  return true;
}

function scoreLocation(expected: ExpectedLocation, got: JobLocation): LocationScore {
  let exact = false;
  if (expected.kind === "worldwide" || expected.kind === "unknown") {
    exact = got.kind === expected.kind;
  } else {
    exact =
      got.kind === "countries" && sameSet(locationCountries(expected), locationCountries(got));
  }
  return { exact, kgExpected: kgAccess(expected), kgGot: kgAccess(got) };
}

/** The expected location as the program's shape, with regions expanded into countries. */
function expectedJobLocation(location: ExpectedLocation): JobLocation {
  if (location.kind === "worldwide") return { kind: "worldwide" };
  if (location.kind === "unknown") return { kind: "unknown" };
  return { kind: "countries", countries: locationCountries(location) };
}

function expectedSkillsAsFound(skills: ExpectedSkills): FoundSkill[] {
  return [
    ...skills.required.map((name) => ({ name, required: true })),
    ...skills.preferred.map((name) => ({ name, required: false })),
  ];
}

function scoreVerdicts(expected: ExpectedAnswer, got: ProgramAnswer): VerdictScore[] {
  const expectedLocation = expectedJobLocation(expected.location);
  const expectedSkills = expectedSkillsAsFound(expected.skills);
  return PROFILES.map(({ profile, skills }) => {
    const user = { country: USER_COUNTRY, skills };
    return {
      profile,
      expected: judgeJob({ location: expectedLocation, skills: expectedSkills }, user).verdict,
      got: judgeJob({ location: got.location, skills: got.skills }, user).verdict,
    };
  });
}

function scoreFormat(expected: ExpectedAnswer, got: ProgramAnswer): FormatScore {
  const expectedFormat = expected.workFormat ?? "remote";
  const expectedCity = expected.city ?? null;
  const gotFormat = got.workFormat ?? "remote";
  const gotCity = got.city ?? null;
  return { exact: expectedFormat === gotFormat && expectedCity === gotCity };
}

export function scoreJob(
  expected: ExpectedAnswer,
  got: ProgramAnswer,
  scoreVerdict = true,
): JobScore {
  return {
    skills: scoreSkills(expected.skills, got.skills),
    salary: scoreSalary(expected.salary, got.salary),
    level: { exact: sameSet(expected.level, got.level) },
    location: scoreLocation(expected.location, got.location),
    format: scoreFormat(expected, got),
    verdicts: scoreVerdict ? scoreVerdicts(expected, got) : [],
  };
}

function ratio(part: number, total: number): number {
  return total === 0 ? 1 : part / total;
}

export function summarize(scores: JobScore[]): EvalSummary {
  const jobs = scores.length;
  let truePositive = 0;
  let falsePositive = 0;
  let falseNegative = 0;
  let flagRight = 0;
  let flagTotal = 0;
  let salaryExact = 0;
  let salaryInvented = 0;
  let levelExact = 0;
  let locationExact = 0;
  let formatExact = 0;
  let kgExact = 0;
  let kgFalseYes = 0;
  let verdictTotal = 0;
  let verdictSame = 0;
  let verdictFalseMatch = 0;

  for (const score of scores) {
    truePositive += score.skills.truePositive;
    falsePositive += score.skills.falsePositive;
    falseNegative += score.skills.falseNegative;
    flagRight += score.skills.flagRight;
    flagTotal += score.skills.flagTotal;
    if (score.salary.exact) salaryExact += 1;
    if (score.salary.invented) salaryInvented += 1;
    if (score.level.exact) levelExact += 1;
    if (score.location.exact) locationExact += 1;
    if (score.format.exact) formatExact += 1;
    if (score.location.kgExpected === score.location.kgGot) kgExact += 1;
    if (score.location.kgExpected === "no" && score.location.kgGot === "yes") kgFalseYes += 1;
    for (const verdict of score.verdicts) {
      verdictTotal += 1;
      if (verdict.expected === verdict.got) verdictSame += 1;
      if (score.location.kgExpected === "no" && verdict.got !== "no") verdictFalseMatch += 1;
    }
  }

  return {
    jobs,
    skillsPrecision: ratio(truePositive, truePositive + falsePositive),
    skillsRecall: ratio(truePositive, truePositive + falseNegative),
    skillsFlag: ratio(flagRight, flagTotal),
    salaryExact: ratio(salaryExact, jobs),
    salaryInvented,
    levelExact: ratio(levelExact, jobs),
    locationExact: ratio(locationExact, jobs),
    formatExact: ratio(formatExact, jobs),
    kgExact: ratio(kgExact, jobs),
    kgFalseYes,
    verdictSame: ratio(verdictSame, verdictTotal),
    verdictFalseMatch,
  };
}
