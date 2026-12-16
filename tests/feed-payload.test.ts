import { expect, test } from "vitest";
import { openDatabase } from "@/db/client";
import { loadFeedJobs } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";

// The site reads the feed on every request from a remote database with a monthly traffic cap,
// and descriptions are most of the bytes, so the feed leaves them out.
test("the feed is loaded without job descriptions", async () => {
  const db = await openDatabase();
  const job: Job = {
    source: "himalayas",
    externalId: "a",
    url: "https://example.com/a",
    title: "Full-stack Developer",
    company: "Acme",
    description: "A very long description.",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  };
  await saveJobs(db, [job]);

  const [loaded] = await loadFeedJobs(db);

  expect(loaded?.title).toBe("Full-stack Developer");
  expect(loaded).not.toHaveProperty("description");
  await db.$client.close();
});
