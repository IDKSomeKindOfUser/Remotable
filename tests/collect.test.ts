import { expect, test } from "vitest";
import { collectAll } from "@/collect";
import { openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { listJobs } from "@/jobs/store";

const now = new Date("2026-12-10T00:00:00Z");
const noNetwork = async () => "";

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://example.com/one",
  title: "Full-stack Developer",
  company: "Acme",
  description: "React",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};
const wwrJob: Job = { ...job, source: "wwr", title: "Backend Developer" };

test("jobs from all sources get into the database", async () => {
  const db = await openDatabase();

  await collectAll(db, { himalayas: async () => [job], wwr: async () => [wwrJob] }, noNetwork, now);

  expect(await listJobs(db)).toHaveLength(2);
});

test("a failed source does not stop the others", async () => {
  const db = await openDatabase();
  const broken = async () => {
    throw new Error("site is down");
  };

  const report = await collectAll(
    db,
    { himalayas: broken, wwr: async () => [wwrJob] },
    noNetwork,
    now,
  );

  expect(await listJobs(db)).toEqual([wwrJob]);
  expect(report).toEqual([
    { source: "himalayas", error: "site is down" },
    { source: "wwr", found: 1 },
  ]);
});

test("the same vacancy from two sources is kept once", async () => {
  const db = await openDatabase();
  const copy = { ...wwrJob, title: "Full-Stack Developer", company: "ACME" };

  await collectAll(db, { himalayas: async () => [job], wwr: async () => [copy] }, noNetwork, now);

  expect(await listJobs(db)).toEqual([job]);
});

test("expired jobs do not stay in the database", async () => {
  const db = await openDatabase();
  const expired = { ...job, expiresAt: new Date("2026-12-09T00:00:00Z") };

  await collectAll(db, { himalayas: async () => [expired] }, noNetwork, now);

  expect(await listJobs(db)).toEqual([]);
});
