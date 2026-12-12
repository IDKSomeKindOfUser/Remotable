import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  collectAshby,
  collectCompanySites,
  collectGreenhouse,
  collectLever,
} from "@/sources/company-sites";

const fixture = (name: string) =>
  readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const greenhouse = fixture("greenhouse.json");
const lever = fixture("lever.json");
const ashby = fixture("ashby.json");

const gitlab = [{ token: "gitlab", name: "GitLab" }];
const ro = [{ token: "ro", name: "Ro" }];
const ashbyBoard = [{ token: "Ashby", name: "Ashby" }];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

test("a Greenhouse job is converted to the common format", async () => {
  const found = await collectGreenhouse(async () => greenhouse, gitlab);
  const { description, ...job } = found.find((item) => item.title.includes("Applied AI")) ?? {
    description: "",
  };

  expect(job).toEqual({
    source: "company",
    externalId: "greenhouse:gitlab:8556658002",
    url: "https://job-boards.greenhouse.io/gitlab/jobs/8556658002",
    title: "Senior Applied AI Engineer, Enterprise AI",
    company: "GitLab",
    location: { kind: "countries", countries: ["US"] },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-05-22T13:16:29Z"),
    expiresAt: new Date("2026-12-19T12:00:00Z"),
  });
  expect(description).toContain("GitLab is the intelligent orchestration platform");
  expect(description).not.toMatch(/<\w|&\w+;/);
});

test("Greenhouse: a remote job with no country is not guessed, other jobs are dropped", async () => {
  const found = await collectGreenhouse(async () => greenhouse, gitlab);

  expect(found.map((job) => job.title)).toEqual([
    "Senior Applied AI Engineer, Enterprise AI",
    "Senior Solutions Architect (South Korea)",
  ]);
  expect(found[1]?.location).toEqual({ kind: "unknown" });
});

test("Greenhouse: an office job is not remote", async () => {
  const body = greenhouse.replaceAll("Remote, United States", "London, United Kingdom");
  const found = await collectGreenhouse(async () => body, gitlab);

  expect(found.map((job) => job.title)).toEqual(["Senior Solutions Architect (South Korea)"]);
});

test("a Lever job is converted to the common format", async () => {
  const found = await collectLever(async () => lever, ro);
  const { description, ...job } = found[0] ?? { description: "" };

  expect(found).toHaveLength(1);
  expect(job).toEqual({
    source: "company",
    externalId: "lever:ro:69cf2f78-588e-4225-b6ed-23954140315d",
    url: "https://jobs.lever.co/ro/69cf2f78-588e-4225-b6ed-23954140315d",
    title: "Senior IT Engineer",
    company: "Ro",
    location: { kind: "countries", countries: ["US"] },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-07-02T16:00:59.218Z"),
    expiresAt: new Date("2026-12-19T12:00:00Z"),
  });
  expect(description.length).toBeGreaterThan(100);
});

test("an Ashby job is converted, countries come from the main and extra locations", async () => {
  const found = await collectAshby(async () => ashby, ashbyBoard);
  const eu = found.find((item) => item.title.endsWith("EU"));
  if (!eu) throw new Error("The EU job is expected");
  const { description, ...job } = eu;

  expect(found.map((item) => item.title).sort()).toEqual([
    "Engineering Manager - EU",
    "Engineering Manager - UK",
  ]);
  expect(job).toMatchObject({
    source: "company",
    externalId: "ashby:Ashby:7458d4e9-da2e-47bd-98cb-adfda43d42b2",
    url: "https://jobs.ashbyhq.com/Ashby/7458d4e9-da2e-47bd-98cb-adfda43d42b2",
    company: "Ashby",
    salary: null,
    publishedAt: new Date("2024-03-04T14:29:08.532Z"),
    expiresAt: new Date("2026-12-19T12:00:00Z"),
  });
  if (job.location.kind !== "countries") throw new Error("Countries are expected");
  expect(job.location.countries).toEqual(expect.arrayContaining(["DE", "NO", "CH"]));
  expect(job.location.countries).not.toContain("US");
  expect(description).not.toMatch(/<\w|&\w+;/);
});

test("Ashby: a job that is not remote is dropped", async () => {
  const body = ashby.replaceAll('"isRemote":true', '"isRemote":false');

  expect(await collectAshby(async () => body, ashbyBoard)).toEqual([]);
});

test("a board with no jobs is not an error", async () => {
  expect(await collectAshby(async () => '{"jobs":[],"apiVersion":"1"}', ashbyBoard)).toEqual([]);
  expect(await collectGreenhouse(async () => '{"jobs":[]}', gitlab)).toEqual([]);
  expect(await collectLever(async () => "[]", ro)).toEqual([]);
});

test("a board in an unfamiliar format is an error", async () => {
  await expect(collectGreenhouse(async () => '{"jobs":[{"x":1}]}', gitlab)).rejects.toThrow(
    "Greenhouse changed its job format",
  );
  await expect(collectLever(async () => '[{"x":1}]', ro)).rejects.toThrow(
    "Lever changed its job format",
  );
  await expect(collectAshby(async () => '{"jobs":[{"x":1}]}', ashbyBoard)).rejects.toThrow(
    "Ashby changed its job format",
  );
});

test("one broken company does not stop the others", async () => {
  const fetchText = async (url: string) => {
    if (url.includes("greenhouse")) return greenhouse;
    throw new Error("404");
  };
  const found = await collectCompanySites(fetchText);

  expect(found.length).toBeGreaterThan(0);
  expect(found.every((job) => job.source === "company")).toBe(true);
});

test("when every company fails, the source fails", async () => {
  await expect(
    collectCompanySites(async () => {
      throw new Error("offline");
    }),
  ).rejects.toThrow();
});
