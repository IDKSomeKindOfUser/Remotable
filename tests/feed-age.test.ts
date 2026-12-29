import { describe, expect, test } from "vitest";
import { buildFeed, type FeedFilters, type FeedJob } from "@/jobs/feed";

const now = new Date("2026-12-20T14:30:00Z");
const day = 86_400_000;
const user = { country: "KG", skills: ["React", "TypeScript", "Node.js"] };
const all: FeedFilters = { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" };

function job(id: string, ageMs: number, overrides: Partial<FeedJob> = {}): FeedJob {
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: "React Developer",
    company: id,
    location: { kind: "worldwide" },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date(now.getTime() - ageMs),
    expiresAt: new Date("2027-01-31T00:00:00Z"),
    skills: user.skills.map((name) => ({ name, required: true })),
    ...overrides,
  };
}

describe("buildFeed maxAgeDays", () => {
  test.each([3, 7, 14, 30])("includes up to %i complete days and future dates", (maxAgeDays) => {
    const cutoff = (maxAgeDays + 1) * day;
    const jobs = [
      job("expired", cutoff),
      job("last-ms", cutoff - 1),
      job("exact", maxAgeDays * day),
      job("future", -day),
    ];
    const feed = buildFeed(jobs, user, { ...all, maxAgeDays }, { now });
    expect(feed.items.map((item) => item.job.externalId)).toEqual(["future", "exact", "last-ms"]);
  });

  test.each([
    null,
    0,
    -1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])("matches the feed without an age limit for %s", (maxAgeDays) => {
    const jobs = [job("old", 40 * day), job("recent", day)];
    const baseline = buildFeed(jobs, user, all, { now });
    expect(baseline.items.map((item) => item.job.externalId)).toEqual(["recent", "old"]);
    expect(buildFeed(jobs, user, { ...all, maxAgeDays }, { now })).toEqual(baseline);
  });

  test.each([
    false,
    true,
  ])("combines age with search, seniority and verdict filters (group=%s)", (group) => {
    const missing = [
      { name: "Go", required: true },
      { name: "Rust", required: true },
    ];
    const jobs = [
      job("old", 8 * day, { skills: missing }),
      job("fresh", day),
      job("other-verdict", 2 * day, { skills: [{ name: "Go", required: true }] }),
      job("other-title", day, { title: "Python Developer" }),
      job("other-level", day, { seniority: ["Junior"] }),
    ];
    const filters: FeedFilters = {
      ...all,
      maxAgeDays: 7,
      query: "React",
      seniority: ["Senior"],
      verdicts: ["fit"],
    };
    const feed = buildFeed(jobs, user, filters, { group, now });
    expect(feed.items.map((item) => item.job.externalId)).toEqual(["fresh"]);
    expect(feed.verdictCounts).toEqual({ fit: 1, maybe: 0, no: 1 });
    expect(feed.topMissing).toEqual([{ name: "Go", count: 1 }]);
    expect(feed.total).toBe(5);
    expect(feed.seniorities).toEqual(["Senior", "Junior"]);
  });

  test("filters rows before choosing the main card and variants", () => {
    const jobs = [
      job("old-fit", 4 * day, { company: "Finch", seniority: ["Junior"] }),
      job("recent", day, {
        company: "Finch",
        skills: [{ name: "Go", required: true }],
      }),
      job("variant", 2 * day, {
        company: "Finch",
        skills: [{ name: "Go", required: true }],
      }),
      job("old-only", 5 * day, { seniority: ["Junior"] }),
    ];
    const feed = buildFeed(jobs, user, { ...all, maxAgeDays: 3 }, { group: true, now });
    expect(feed.items.map((item) => item.job.externalId)).toEqual(["recent"]);
    expect(feed.items[0]?.variants?.map((item) => item.job.externalId)).toEqual(["variant"]);
    expect(feed.verdictCounts).toEqual({ fit: 0, maybe: 0, no: 1 });
    expect(feed.topMissing).toEqual([{ name: "Go", count: 1 }]);
    expect(feed.total).toBe(2);
    expect(feed.seniorities).toEqual(["Junior", "Senior"]);
  });
});
