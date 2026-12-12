import { expect, test } from "vitest";
import type { JobLocation } from "@/jobs/job";
import { judgeJob } from "@/jobs/verdict";

const worldwide: JobLocation = { kind: "worldwide" };
const req = (...names: string[]) => names.map((name) => ({ name, required: true }));
const opt = (...names: string[]) => names.map((name) => ({ name, required: false }));

const verdict = (
  skills: { name: string; required: boolean }[],
  userSkills: string[],
  location: JobLocation = worldwide,
  country = "KG",
) => judgeJob({ location, skills }, { country, skills: userSkills }).verdict;

test("all required skills and most of the rest: fit", () => {
  expect(
    judgeJob(
      { location: worldwide, skills: [...req("Python", "Django", "PostgreSQL"), ...opt("Docker")] },
      { country: "KG", skills: ["Python", "Django", "PostgreSQL"] },
    ),
  ).toEqual({
    verdict: "fit",
    countryBlocked: false,
    matched: ["Python", "Django", "PostgreSQL"],
    missingRequired: [],
    missingOptional: ["Docker"],
  });
});

test("one missing required skill still fits when 75% of the weight is covered", () => {
  expect(
    verdict(req("Python", "Django", "PostgreSQL", "Docker"), ["Python", "Django", "Docker"]),
  ).toBe("fit");
});

test("two missing required skills are never a fit", () => {
  const result = judgeJob(
    {
      location: worldwide,
      skills: req("Python", "Django", "Flask", "FastAPI", "Docker", "AWS", "Redis", "Kafka"),
    },
    { country: "KG", skills: ["Python", "Django", "Flask", "FastAPI", "Docker", "AWS"] },
  );
  expect(result.verdict).toBe("maybe");
  expect(result.missingRequired).toEqual(["Redis", "Kafka"]);
});

test("half of the required skills: maybe", () => {
  expect(verdict(req("TypeScript", "React"), ["TypeScript"])).toBe("maybe");
});

test("exactly 40% of the weight is still maybe", () => {
  expect(verdict(req("Go", "Kubernetes", "Terraform", "AWS", "PostgreSQL"), ["Go", "AWS"])).toBe(
    "maybe",
  );
});

test("less than 40% of the weight: not a fit", () => {
  expect(verdict(req("Java", "Spring", "Kafka"), ["Java"])).toBe("no");
});

test("required skills weigh more than nice-to-have ones", () => {
  const skills = [...req("Python", "Django"), ...opt("Docker", "AWS")];
  expect(verdict(skills, ["Python", "Django"])).toBe("maybe");
  expect(verdict(skills, ["Docker", "AWS"])).toBe("no");
});

test("a job closed to the user's country is never a fit", () => {
  const location: JobLocation = { kind: "countries", countries: ["US", "CA"] };
  expect(
    judgeJob({ location, skills: req("Python") }, { country: "KG", skills: ["Python"] }),
  ).toEqual({
    verdict: "no",
    countryBlocked: true,
    matched: ["Python"],
    missingRequired: [],
    missingOptional: [],
  });
});

test("the user's country in the list, worldwide or unknown location do not block", () => {
  const names = ["Python", "Django", "Docker"];
  const skills = req(...names);
  expect(verdict(skills, names, { kind: "countries", countries: ["US", "KG"] })).toBe("fit");
  expect(verdict(skills, names, worldwide)).toBe("fit");
  expect(verdict(skills, names, { kind: "unknown" })).toBe("fit");
});

test("fewer than three matched skills are never a fit, even with full coverage", () => {
  expect(verdict(req("Python", "Django"), ["Python", "Django"])).toBe("maybe");
  expect(verdict(req("REST"), ["REST"])).toBe("maybe");
  expect(verdict(req("Python", "Django", "Docker"), ["Python", "Django", "Docker"])).toBe("fit");
});

test("basic skills alone are not a fit: at least two matched skills must be core ones", () => {
  expect(verdict(req("Git", "REST", "Linux"), ["Git", "REST", "Linux"])).toBe("maybe");
  expect(verdict(req("JavaScript", "HTML", "CSS"), ["JavaScript", "HTML", "CSS"])).toBe("maybe");
  expect(verdict(req("SQL", "CI/CD", "Figma"), ["SQL", "CI/CD", "Figma"])).toBe("maybe");
  expect(
    verdict(req("JavaScript", "TypeScript", "HTML"), ["JavaScript", "TypeScript", "HTML"]),
  ).toBe("fit");
});

test("a job without found skills: maybe, unless the country blocks it", () => {
  expect(verdict([], ["Python"])).toBe("maybe");
  expect(verdict([], [])).toBe("maybe");
  expect(verdict([], ["Python"], { kind: "countries", countries: ["DE"] })).toBe("no");
});

test("a user without skills misses everything", () => {
  expect(
    judgeJob(
      { location: worldwide, skills: [...req("Python"), ...opt("Docker")] },
      { country: "KG", skills: [] },
    ),
  ).toEqual({
    verdict: "no",
    countryBlocked: false,
    matched: [],
    missingRequired: ["Python"],
    missingOptional: ["Docker"],
  });
});

test("user skills match by any spelling; unknown and repeated ones are ignored", () => {
  const result = judgeJob(
    { location: worldwide, skills: [...req("React", "PostgreSQL"), ...opt("Kubernetes")] },
    { country: "KG", skills: ["react.js", "Postgres", "postgres", "k8s", "Cooking"] },
  );
  expect(result.verdict).toBe("fit");
  expect(result.matched).toEqual(["React", "PostgreSQL", "Kubernetes"]);
});

test("lists keep the job's skill order", () => {
  const result = judgeJob(
    { location: worldwide, skills: [...req("Docker", "Go", "AWS"), ...opt("Redis", "Kafka")] },
    { country: "KG", skills: ["AWS", "Kafka", "Docker"] },
  );
  expect(result.matched).toEqual(["Docker", "AWS", "Kafka"]);
  expect(result.missingRequired).toEqual(["Go"]);
  expect(result.missingOptional).toEqual(["Redis"]);
});
