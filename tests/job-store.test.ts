import { expect, test } from "vitest";
import { openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { listJobs, saveJobs } from "@/jobs/store";

const job: Job = {
  source: "himalayas",
  externalId: "https://himalayas.app/companies/acme/jobs/dev",
  url: "https://himalayas.app/companies/acme/jobs/dev?utm_source=api",
  title: "Full-stack Developer",
  company: "Acme",
  description: "React and Node.js",
  location: { kind: "countries", countries: ["KG", "KZ"] },
  seniority: ["Senior"],
  salary: { min: 50000, max: 70000, currency: "USD", period: "annual" },
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};

test("a saved job is read back unchanged from a fresh database", async () => {
  const db = await openDatabase();

  await saveJobs(db, [job]);

  expect(await listJobs(db)).toEqual([job]);
});
