import { expect, test } from "vitest";
import { openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { deleteExpiredJobs, listJobs, saveJobs } from "@/jobs/store";

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://himalayas.app/one",
  title: "Developer",
  company: "Acme",
  description: "React",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2026-12-20T00:00:00Z"),
};

test("saving a job again updates it instead of adding a duplicate", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job]);

  await saveJobs(db, [{ ...job, title: "Senior Developer" }]);

  expect(await listJobs(db)).toEqual([{ ...job, title: "Senior Developer" }]);
});

test("the same id in different sources is two jobs", async () => {
  const db = await openDatabase();

  await saveJobs(db, [job, { ...job, source: "hn", company: "Other" }]);

  expect(await listJobs(db)).toHaveLength(2);
});

test("expired jobs are deleted and the rest stay", async () => {
  const db = await openDatabase();
  const later = { ...job, externalId: "two", expiresAt: new Date("2026-12-31T00:00:00Z") };
  await saveJobs(db, [job, later]);

  await deleteExpiredJobs(db, new Date("2026-12-25T00:00:00Z"));

  expect(await listJobs(db)).toEqual([later]);
});
