import { expect, test } from "vitest";
import { closeDatabase, openDatabase } from "@/db/client";
import { buildFeed, type FeedFilters, loadFeedJobs } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";

test("classifies the description, filters stored jobs by language, and merges a translated duplicate", async () => {
  const db = await openDatabase();
  const base: Job = {
    source: "telegram",
    externalId: "ru",
    url: "https://example.com/jobs/1",
    title: "Senior TypeScript Developer",
    description: "Ищем разработчика. Опыт работы с TypeScript и командами разработки.",
    company: "Example",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-01-01"),
    expiresAt: new Date("2027-01-01"),
  };
  try {
    await saveJobs(db, [base]);
    await saveJobs(db, [
      {
        ...base,
        source: "company",
        externalId: "copy",
        title: "Старший разработчик TypeScript",
        url: `${base.url}?utm_source=careers`,
        description: "Build and maintain internal services.",
      },
      {
        ...base,
        externalId: "en",
        url: "https://example.com/jobs/2",
        title: "Backend Developer",
        description: "Build and maintain internal services.",
      },
    ]);
    const jobs = await loadFeedJobs(db);
    const filters = {
      query: "",
      country: "KG",
      verdicts: [],
      seniority: [],
      sort: "new",
    } satisfies FeedFilters;
    const user = { country: "KG", skills: [] };
    expect(jobs.map((job) => [job.externalId, Reflect.get(job, "language")]).sort()).toEqual([
      ["en", "en"],
      ["ru", "ru"],
    ]);
    expect(buildFeed(jobs, user, filters).items).toHaveLength(2);
    const russian = { ...filters, language: "ru" } as const;
    expect(buildFeed(jobs, user, russian).items.map(({ job }) => job.externalId)).toEqual(["ru"]);
  } finally {
    await closeDatabase(db);
  }
});
