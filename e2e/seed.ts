import { mkdir, rm } from "node:fs/promises";
import { closeDatabase, openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";
import { updateJobSkills } from "@/skills/store";

const FOLDER = ".data/e2e";
const DAY = 24 * 60 * 60 * 1000;

function job(externalId: string, fields: Partial<Job>): Job {
  return {
    source: "himalayas",
    externalId,
    url: `https://example.com/${externalId}`,
    title: "Developer",
    company: "Acme",
    description: "",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date(Date.now() - DAY),
    expiresAt: new Date(Date.now() + 30 * DAY),
    ...fields,
  };
}

await rm(FOLDER, { recursive: true, force: true });
await mkdir(FOLDER, { recursive: true });
const db = await openDatabase(FOLDER);
await saveJobs(db, [
  job("frontend", {
    title: "Frontend Developer",
    company: "Northwind",
    description:
      "Requirements: React, TypeScript and Next.js. You will build the web app. " +
      "Need an accommodation? Contact access@northwind.example. " +
      "Send your resume to jobs@northwind.example.",
  }),
  job("backend", {
    title: "Backend Engineer",
    company: "Contoso",
    description: "Requirements: Python, Django and PostgreSQL. You will build the API.",
    language: "ru",
  }),
  job("us-only", {
    title: "Mobile Developer",
    company: "Fabrikam",
    description: "Requirements: React, TypeScript and Next.js. US residents only.",
    location: { kind: "countries", countries: ["US"] },
  }),
]);
await updateJobSkills(db);
await closeDatabase(db);
