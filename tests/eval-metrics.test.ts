import { expect, test } from "vitest";
import { type ExpectedAnswer, type ProgramAnswer, scoreJob, summarize } from "@/evals/metrics";
import { countriesIn } from "@/jobs/places";

// Three postings with known answers. Every number below is counted by hand.

const none = { required: [], preferred: [], outsideCatalog: [] };

const expectedA: ExpectedAnswer = {
  skills: { required: ["React", "TypeScript"], preferred: ["Git"], outsideCatalog: [] },
  salary: { min: 100, max: 150, currency: "USD", period: "annual" },
  level: ["Senior"],
  location: { kind: "worldwide", countries: [], regions: [] },
  usOnly: false,
};
const gotA: ProgramAnswer = {
  skills: [
    { name: "React", required: true },
    { name: "TypeScript", required: false },
    { name: "Docker", required: false },
  ],
  salary: { min: 100, max: 150, currency: "USD", period: "annual" },
  level: ["Senior"],
  location: { kind: "worldwide" },
};

const expectedB: ExpectedAnswer = {
  skills: { required: ["Python", "Django"], preferred: [], outsideCatalog: [] },
  salary: null,
  level: [],
  location: { kind: "countries", countries: ["US"], regions: [] },
  usOnly: true,
};
const gotB: ProgramAnswer = {
  skills: [
    { name: "Python", required: true },
    { name: "Django", required: true },
  ],
  salary: { min: null, max: 90000, currency: "USD", period: "annual" },
  level: ["Mid"],
  location: { kind: "worldwide" },
};

const expectedC: ExpectedAnswer = {
  skills: { ...none, required: ["Go"] },
  salary: { min: 5000, max: 5000, currency: "EUR", period: "monthly" },
  level: ["Lead"],
  location: { kind: "regions", countries: [], regions: ["EMEA"] },
  usOnly: false,
};
const gotC: ProgramAnswer = {
  skills: [],
  salary: { min: 5000, max: 5000, currency: "EUR", period: "monthly" },
  level: ["Lead"],
  location: { kind: "countries", countries: countriesIn("EMEA") },
};

test("skills are counted by name, the flag only on skills both sides have", () => {
  const { skills } = scoreJob(expectedA, gotA);
  expect(skills).toMatchObject({
    truePositive: 2,
    falsePositive: 1,
    falseNegative: 1,
    flagRight: 1,
    flagTotal: 2,
    missing: ["Git"],
    extra: ["Docker"],
  });
});

test("salary: exact match, a salary the text does not have, and no salary at all", () => {
  expect(scoreJob(expectedA, gotA).salary).toEqual({ exact: true, invented: false });
  expect(scoreJob(expectedB, gotB).salary).toEqual({ exact: false, invented: true });
  expect(scoreJob(expectedB, { ...gotB, salary: null }).salary).toEqual({
    exact: true,
    invented: false,
  });
});

test("level compares the lists as sets", () => {
  expect(scoreJob(expectedB, gotB).level.exact).toBe(false);
  expect(scoreJob(expectedA, { ...gotA, level: ["Senior"] }).level.exact).toBe(true);
});

test("a region in the answer is expanded before the comparison with countries", () => {
  const score = scoreJob(expectedC, gotC);
  expect(score.location).toEqual({ exact: true, kgExpected: "no", kgGot: "no" });
  expect(scoreJob(expectedA, gotA).location).toEqual({
    exact: true,
    kgExpected: "yes",
    kgGot: "yes",
  });
  expect(scoreJob(expectedB, gotB).location).toEqual({
    exact: false,
    kgExpected: "no",
    kgGot: "yes",
  });
});

test("unknown location means unclear for a candidate in Kyrgyzstan", () => {
  const unknown: ExpectedAnswer = {
    ...expectedA,
    location: { kind: "unknown", countries: [], regions: [] },
  };
  const score = scoreJob(unknown, { ...gotA, location: { kind: "unknown" } });
  expect(score.location).toEqual({ exact: true, kgExpected: "unclear", kgGot: "unclear" });
});

test("verdicts are judged for a JS/TS and a Python profile from Kyrgyzstan", () => {
  const verdicts = scoreJob(expectedB, gotB).verdicts;
  expect(verdicts.map((verdict) => verdict.profile)).toEqual(["js", "python"]);
  expect(verdicts.find((verdict) => verdict.profile === "python")).toMatchObject({
    expected: "no",
    got: "maybe",
  });
  expect(verdicts.find((verdict) => verdict.profile === "js")).toMatchObject({
    expected: "no",
    got: "no",
  });
});

test("summary over three postings", () => {
  const scores = [scoreJob(expectedA, gotA), scoreJob(expectedB, gotB), scoreJob(expectedC, gotC)];
  const summary = summarize(scores);
  expect(summary.jobs).toBe(3);
  expect(summary.skillsPrecision).toBeCloseTo(4 / 5, 6);
  expect(summary.skillsRecall).toBeCloseTo(4 / 6, 6);
  expect(summary.skillsFlag).toBeCloseTo(3 / 4, 6);
  expect(summary.salaryExact).toBeCloseTo(2 / 3, 6);
  expect(summary.salaryInvented).toBe(1);
  expect(summary.levelExact).toBeCloseTo(2 / 3, 6);
  expect(summary.locationExact).toBeCloseTo(2 / 3, 6);
  expect(summary.kgExact).toBeCloseTo(2 / 3, 6);
  expect(summary.kgFalseYes).toBe(1);
  expect(summary.verdictSame).toBeCloseTo(5 / 6, 6);
  expect(summary.verdictFalseMatch).toBe(1);
});

test("an empty set gives ratios of 1 and counts of 0, not NaN", () => {
  const summary = summarize([]);
  expect(summary).toMatchObject({
    jobs: 0,
    skillsPrecision: 1,
    skillsRecall: 1,
    skillsFlag: 1,
    kgFalseYes: 0,
    verdictFalseMatch: 0,
  });
});
