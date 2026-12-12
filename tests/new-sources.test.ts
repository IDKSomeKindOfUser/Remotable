import { expect, test } from "vitest";
import { SOURCE_LABELS } from "@/app/_components/format";
import { openDatabase } from "@/db/client";
import { buildFeed } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { listJobs, saveJobs } from "@/jobs/store";
import { sources } from "@/sources";

const newSources = ["arbeitnow", "aidevjobs", "level", "aijobs", "telegram"] as const;

const base: Job = {
  source: "himalayas",
  externalId: "same-id",
  url: "https://example.com/job",
  title: "Software Engineer",
  company: "Example",
  description: "TypeScript",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-12T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};

test("all new collectors and visible source names are registered", () => {
  expect(Object.keys(sources)).toEqual(expect.arrayContaining([...newSources]));
  expect(SOURCE_LABELS).toMatchObject({
    arbeitnow: "Arbeitnow",
    aidevjobs: "AI Dev Jobs",
    level: "Level",
    aijobs: "Artificial Intelligence Jobs",
    telegram: "Telegram",
  });
});

test("all new source values can be saved without duplicates on a repeated run", async () => {
  const db = await openDatabase();
  const found = newSources.map((source) => ({
    ...base,
    source,
    company: `${source} company`,
    title: `${source} Engineer`,
  }));

  await saveJobs(db, found);
  await saveJobs(db, found);

  const stored = await listJobs(db);
  expect(stored).toHaveLength(5);
  expect(new Set(stored.map((job) => job.source))).toEqual(new Set(newSources));
  expect(stored.every((job) => job.externalId === "same-id")).toBe(true);
  await db.$client.close();
});

test("feed search finds a vacancy from every new source", async () => {
  const db = await openDatabase();
  const found = newSources.map((source) => ({
    ...base,
    source,
    company: `${source} company`,
    title: `${source} Engineer`,
  }));
  await saveJobs(db, found);
  const jobs = (await listJobs(db)).map((job) => ({ ...job, skills: [] }));

  for (const source of newSources) {
    const feed = buildFeed(
      jobs,
      { country: "KG", skills: [] },
      { query: source, country: "KG", verdicts: [], seniority: [], sort: "new" },
    );
    expect(feed.items.map((item) => item.job.source)).toEqual([source]);
  }
  await db.$client.close();
});
