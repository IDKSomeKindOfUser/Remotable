import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectAll } from "@/collect";
import { openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { listJobs } from "@/jobs/store";

const rates = readFileSync(new URL("fixtures/frankfurter.json", import.meta.url), "utf8");
const now = new Date("2026-12-12T00:00:00Z");

const base: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://example.com/one",
  title: "Developer",
  company: "Acme",
  description: "",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};

function withSalary(source: Job["source"], salary: Job["salary"]): Job {
  return {
    ...base,
    source,
    externalId: source,
    company: `${source} company`,
    title: `${source} Engineer`,
    salary,
  };
}

test("non-USD salaries become annual USD with one shared Frankfurter request", async () => {
  const db = await openDatabase();
  let rateRequests = 0;
  const fetchText = async (url: string) => {
    rateRequests += 1;
    expect(url).toBe("https://api.frankfurter.dev/v2/rates?base=USD");
    return rates;
  };
  const sources = {
    himalayas: async () => [
      withSalary("himalayas", {
        min: 100000,
        max: 200000,
        currency: "EUR",
        period: "annual",
      }),
    ],
    wwr: async () => [
      withSalary("wwr", { min: 1000, max: null, currency: "GBP", period: "monthly" }),
    ],
    hn: async () => [withSalary("hn", { min: 50, max: null, currency: "CAD", period: "hourly" })],
  };

  await collectAll(db, sources, fetchText, now);
  const stored = await listJobs(db);
  const bySource = new Map(stored.map((job) => [job.source, job.salary]));

  expect(bySource.get("himalayas")).toEqual({
    min: 108220,
    max: 216441,
    currency: "USD",
    period: "annual",
  });
  expect(bySource.get("wwr")).toEqual({
    min: 15572,
    max: null,
    currency: "USD",
    period: "annual",
  });
  expect(bySource.get("hn")).toEqual({
    min: 72509,
    max: null,
    currency: "USD",
    period: "annual",
  });
  expect(rateRequests).toBe(1);
  await db.$client.close();
});

test.each<[string, number, number]>([
  ["annual", 10, 20],
  ["monthly", 120, 240],
  ["weekly", 520, 1040],
  ["daily", 2600, 5200],
  ["hourly", 20800, 41600],
])("USD salary with %s period becomes annual without a rates request", async (period, min, max) => {
  const db = await openDatabase();
  let rateRequests = 0;
  const fetchText = async () => {
    rateRequests += 1;
    return rates;
  };

  await collectAll(
    db,
    {
      himalayas: async () => [
        withSalary("himalayas", { min: 10, max: 20, currency: "USD", period }),
      ],
    },
    fetchText,
    now,
  );

  expect((await listJobs(db))[0]?.salary).toEqual({ min, max, currency: "USD", period: "annual" });
  expect(rateRequests).toBe(0);
  await db.$client.close();
});

test("null salary never requests rates", async () => {
  const db = await openDatabase();
  let rateRequests = 0;
  const fetchText = async () => {
    rateRequests += 1;
    return rates;
  };

  await collectAll(db, { himalayas: async () => [base] }, fetchText, now);

  expect((await listJobs(db))[0]?.salary).toBeNull();
  expect(rateRequests).toBe(0);
  await db.$client.close();
});

test("a missing exchange rate drops only that salary, the job is kept", async () => {
  const db = await openDatabase();
  const report = await collectAll(
    db,
    {
      himalayas: async () => [
        withSalary("himalayas", { min: 100, max: null, currency: "XXX", period: "annual" }),
        withSalary("wwr", { min: 1000, max: null, currency: "USD", period: "monthly" }),
      ],
    },
    async () => rates,
    now,
  );

  expect(report).toEqual([{ source: "himalayas", found: 2 }]);
  const jobs = await listJobs(db);
  expect(jobs.find((job) => job.externalId === "himalayas")?.salary).toBeNull();
  expect(jobs.find((job) => job.externalId === "wwr")?.salary).toEqual({
    min: 12000,
    max: null,
    currency: "USD",
    period: "annual",
  });
  await db.$client.close();
});

test("when Frankfurter is down, jobs are kept and only non-USD salaries are dropped", async () => {
  const db = await openDatabase();
  const report = await collectAll(
    db,
    {
      himalayas: async () => [
        withSalary("himalayas", { min: 100, max: null, currency: "EUR", period: "annual" }),
        withSalary("wwr", { min: 50000, max: null, currency: "USD", period: "annual" }),
      ],
    },
    async () => {
      throw new Error("network down");
    },
    now,
  );

  expect(report).toEqual([{ source: "himalayas", found: 2 }]);
  const jobs = await listJobs(db);
  expect(jobs.find((job) => job.externalId === "himalayas")?.salary).toBeNull();
  expect(jobs.find((job) => job.externalId === "wwr")?.salary?.min).toBe(50000);
  await db.$client.close();
});
