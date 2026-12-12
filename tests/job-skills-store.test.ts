import { expect, test } from "vitest";
import { collectAll } from "@/collect";
import { openDatabase } from "@/db/client";
import { skills } from "@/db/schema";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";
import { SKILLS } from "@/skills/catalog";
import { listJobSkills, updateJobSkills } from "@/skills/store";

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://example.com/one",
  title: "Python Developer",
  company: "Acme",
  description: "Requirements:\n * Django\nNice to have:\n * Docker",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};

const expected = {
  source: "himalayas",
  externalId: "one",
  skills: [
    { name: "Python", required: true },
    { name: "Django", required: true },
    { name: "Docker", required: false },
  ],
};

test("skills of saved jobs are stored and read back", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job]);

  await updateJobSkills(db);

  expect(await listJobSkills(db)).toEqual([expected]);
});

test("the skills table holds the whole catalog", async () => {
  const db = await openDatabase();

  await updateJobSkills(db);
  await updateJobSkills(db);

  const rows = await db.select({ name: skills.name }).from(skills);
  expect(rows.map((row) => row.name).sort()).toEqual(SKILLS.map((skill) => skill.name).sort());
});

test("a repeated update gives the same result and follows a changed description", async () => {
  const db = await openDatabase();
  await saveJobs(db, [job]);
  await updateJobSkills(db);
  await updateJobSkills(db);
  expect(await listJobSkills(db)).toEqual([expected]);

  await saveJobs(db, [{ ...job, title: "Developer", description: "Go" }]);
  await updateJobSkills(db);

  expect(await listJobSkills(db)).toEqual([
    { source: "himalayas", externalId: "one", skills: [{ name: "Go", required: true }] },
  ]);
});

test("a job without skills is listed with an empty list", async () => {
  const db = await openDatabase();
  await saveJobs(db, [{ ...job, title: "Office Manager", description: "Coffee" }]);

  await updateJobSkills(db);

  expect(await listJobSkills(db)).toEqual([{ source: "himalayas", externalId: "one", skills: [] }]);
});

test("collecting jobs also finds their skills", async () => {
  const db = await openDatabase();

  await collectAll(
    db,
    { himalayas: async () => [job] },
    async () => "",
    new Date("2026-12-10T00:00:00Z"),
  );

  expect(await listJobSkills(db)).toEqual([expected]);
});
