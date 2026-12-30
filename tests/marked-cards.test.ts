import { beforeEach, expect, test, vi } from "vitest";
import { markedJobsAction } from "@/app/actions";
import { type FeedJob, markedCards } from "@/jobs/feed";
import { markKey } from "@/marks/marks";

const db = {};
const { cachedFeedJobs } = vi.hoisted(() => ({ cachedFeedJobs: vi.fn() }));
vi.mock("@/db/client", async (original) => ({
  ...(await original<typeof import("@/db/client")>()),
  sharedDatabase: async () => db,
}));
vi.mock("@/jobs/feed-cache", () => ({ cachedFeedJobs }));

const user = { country: "KG", skills: ["Go", "React", "Python"] };
const key = (id: string) => markKey("himalayas", id);

function job(id: string, fields: Partial<FeedJob> = {}): FeedJob {
  return {
    source: "himalayas",
    externalId: id,
    title: "Engineer",
    company: "Example",
    url: `https://example.com/${id}`,
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-01T12:00:00Z"),
    expiresAt: new Date("2027-01-01T12:00:00Z"),
    skills: user.skills.map((name) => ({ name, required: true })),
    ...fields,
  };
}

const office = job("office", {
  workFormat: "office",
  location: { kind: "countries", countries: ["US"] },
});
const best = job("best");
const newer = job("newer", { skills: [], publishedAt: new Date("2026-12-02T12:00:00Z") });
const older = job("older", { skills: [] });
const jobs = [older, newer, best, office, job("unmarked")];
const groups = [
  [key("office")],
  [key("gone")],
  [key("older"), key("gone"), key("newer"), key("best")],
];

test("markedCards keeps group positions, judges foreign office jobs and ranks surviving rows", () => {
  const input = structuredClone({ jobs, user, groups });
  const cards = markedCards(input.jobs, input.user, input.groups);
  expect(cards).toEqual([
    { job: office, result: expect.objectContaining({ verdict: "no", countryBlocked: true }) },
    null,
    {
      job: best,
      result: expect.objectContaining({ verdict: "fit", matched: user.skills }),
      variants: [
        { job: newer, result: expect.objectContaining({ verdict: "maybe" }) },
        { job: older, result: expect.objectContaining({ verdict: "maybe" }) },
      ],
    },
  ]);
  expect(input).toEqual({ jobs, user, groups });
});

beforeEach(() => {
  cachedFeedJobs.mockReset().mockResolvedValue(jobs);
});

test("markedJobsAction reads cached jobs and applies the supplied country and skills", async () => {
  const cards = await markedJobsAction(groups, "US", []);
  expect(cachedFeedJobs).toHaveBeenCalledWith(db);
  expect(cards).toEqual([
    { job: office, result: expect.objectContaining({ countryBlocked: false, verdict: "no" }) },
    null,
    {
      job: newer,
      result: expect.objectContaining({ verdict: "maybe" }),
      variants: [
        { job: older, result: expect.objectContaining({ verdict: "maybe" }) },
        { job: best, result: expect.objectContaining({ verdict: "no" }) },
      ],
    },
  ]);
});

test("markedJobsAction accepts all inclusive limits", async () => {
  const keys = Array.from({ length: 200 }, (_, i) => String(i).padStart(250, "x"));
  const manyGroups = Array.from({ length: 24 }, () => keys);
  const skills = Array.from({ length: 300 }, (_, i) => String(i).padStart(80, "s"));
  expect(await markedJobsAction(manyGroups, "AZ", skills)).toEqual(Array(24).fill(null));
});

test.each([
  ["non-array groups", null, "KG", []],
  ["25 groups", Array(25).fill([key("best")]), "KG", []],
  ["non-array group", [key("best")], "KG", []],
  ["empty group", [[]], "KG", []],
  ["201 keys", [Array(201).fill(key("best"))], "KG", []],
  ["non-string key", [[1]], "KG", []],
  ["251-character key", [["x".repeat(251)]], "KG", []],
  ["non-string country", groups, 12, []],
  ["one letter", groups, "K", []],
  ["three letters", groups, "KGZ", []],
  ["lowercase", groups, "kg", []],
  ["non-letter", groups, "K1", []],
  ["non-array skills", groups, "KG", "Go"],
  ["301 skills", groups, "KG", Array(301).fill("Go")],
  ["non-string skill", groups, "KG", [1]],
  ["81-character skill", groups, "KG", ["s".repeat(81)]],
])("markedJobsAction rejects %s before reading jobs", async (_, input, country, skills) => {
  expect(await markedJobsAction(input, country, skills)).toBeNull();
  expect(cachedFeedJobs).not.toHaveBeenCalled();
});
