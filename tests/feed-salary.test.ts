import { expect, test } from "vitest";
import { buildFeed, type FeedFilters, type FeedJob } from "@/jobs/feed";

function makeJob(
  id: string,
  salary: FeedJob["salary"],
  publishedAt = "2026-12-01T00:00:00Z",
): FeedJob {
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: "Developer",
    company: "Acme",
    description: "",
    location: { kind: "worldwide" },
    seniority: [],
    salary,
    publishedAt: new Date(publishedAt),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
    skills: [],
  };
}

const high = makeJob("high", {
  min: 90000,
  max: 150000,
  currency: "USD",
  period: "annual",
});
const low = makeJob(
  "low",
  { min: 20000, max: 40000, currency: "USD", period: "annual" },
  "2026-12-05T00:00:00Z",
);
const oneSided = makeJob(
  "one-sided",
  { min: 120000, max: null, currency: "USD", period: "annual" },
  "2026-12-03T00:00:00Z",
);
const noSalary = makeJob("no-salary", null, "2026-12-04T00:00:00Z");
const jobs = [low, high, noSalary, oneSided];

const all: FeedFilters = { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" };
const user = { country: "KG", skills: [] };

function ids(filters: Partial<FeedFilters>): string[] {
  return buildFeed(jobs, user, { ...all, ...filters }).items.map((item) => item.job.externalId);
}

test("minimum salary uses the top of the range or the one-sided amount", () => {
  expect(ids({ minSalary: 100000 })).toEqual(["one-sided", "high"]);
  expect(ids({ minSalary: 0 })).toHaveLength(4);
});

test("salary sort is descending and jobs without pay stay last", () => {
  expect(ids({ sort: "salary" })).toEqual(["high", "one-sided", "low", "no-salary"]);
});

test("salary filter and sort work together", () => {
  expect(ids({ minSalary: 100000, sort: "salary" })).toEqual(["high", "one-sided"]);
});
