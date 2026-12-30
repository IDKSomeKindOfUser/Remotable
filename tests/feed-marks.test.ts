import { describe, expect, test } from "vitest";
import { buildFeed, type FeedFilters, type FeedJob } from "@/jobs/feed";
import { markKey } from "@/marks/marks";

function makeJob(id: string, over: Partial<FeedJob> = {}): FeedJob {
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: `Developer ${id}`,
    company: "Acme",
    description: "",
    location: { kind: "worldwide" },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
    skills: [{ name: "Go", required: true }],
    ...over,
  };
}

const user = { country: "KG", skills: ["React"] };
const all: FeedFilters = { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" };

function feedWithout(ids: string[], jobs: FeedJob[], group = true, filters = all) {
  const keys = new Set(ids.map((id) => markKey("himalayas", id)));
  return buildFeed(jobs, user, filters, { group, hidden: (key) => keys.has(key) });
}

describe("jobs the visitor put away", () => {
  test.each([true, false])("leave the feed and every count (grouped: %s)", (group) => {
    const jobs = [makeJob("1"), makeJob("2"), makeJob("3")];
    const feed = feedWithout(["2"], jobs, group);
    expect(feed.items.map((item) => item.job.externalId)).toEqual(["1", "3"]);
    expect(feed.total).toBe(2);
    expect(feed.verdictCounts.no).toBe(2);
    expect(feed.topMissing).toEqual([{ name: "Go", count: 2 }]);
  });

  test("one row put away takes the whole card with it", () => {
    const jobs = [makeJob("1", { title: "Developer" }), makeJob("2", { title: "Developer" })];
    expect(feedWithout([], jobs).items).toHaveLength(1);
    expect(feedWithout(["2"], jobs).items).toHaveLength(0);
  });

  test("the card stays away when a filter leaves only its other row", () => {
    const jobs = [
      makeJob("1", { title: "Developer" }),
      makeJob("2", { title: "Developer", publishedAt: new Date("2026-10-01T00:00:00Z") }),
    ];
    const feed = buildFeed(
      jobs,
      user,
      { ...all, maxAgeDays: 7 },
      {
        group: true,
        now: new Date("2026-12-02T00:00:00Z"),
        hidden: (key) => key === markKey("himalayas", "2"),
      },
    );
    expect(feed.items).toHaveLength(0);
  });

  test("the list of levels does not jump when a job is put away", () => {
    const jobs = [makeJob("1"), makeJob("2", { seniority: ["Junior"] })];
    expect(feedWithout(["2"], jobs).seniorities).toEqual(["Junior", "Senior"]);
  });
});
