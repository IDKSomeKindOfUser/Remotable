import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { collectLevelJobs } from "@/sources/level-jobs";

const list = readFileSync(new URL("fixtures/level-list.json", import.meta.url), "utf8");
const detail = readFileSync(new URL("fixtures/level-job.json", import.meta.url), "utf8");
const jobId = "76165313-7347-4fcf-b4b8-30f71f724cc8";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

async function collect(listBody = list, detailBody = detail) {
  return collectLevelJobs(async (input) => {
    const url = new URL(input);
    if (url.pathname === "/api/v1/jobs") {
      expect(url.searchParams.get("remote")).toBe("true");
      expect(url.searchParams.get("ai_level_min")).toBe("3");
      expect(url.searchParams.get("posted_within_hours")).toBe("168");
      expect(url.searchParams.get("per_page")).toBe("20");
      expect(url.searchParams.get("page")).toBe("1");
      return listBody;
    }
    if (url.pathname === `/api/v1/jobs/${jobId}`) return detailBody;
    throw new Error(`Unexpected request: ${input}`);
  });
}

function editFixture(body: string, changes: Record<string, unknown>): string {
  return JSON.stringify({ ...JSON.parse(body), ...changes });
}

test("a Level list item and its detail are converted to one vacancy", async () => {
  const found = await collect();
  expect(found).toHaveLength(1);
  const { description, ...job } = found[0] ?? { description: "" };

  expect(job).toEqual({
    source: "level",
    externalId: jobId,
    url: "https://jobsbylevel.com/jobs/ai-compiler-engineer-at-encharge-ai-at-jobicy-67e43b?utm_source=api&utm_medium=api&utm_campaign=job_lookup",
    title: "AI Compiler Engineer at EnCharge AI",
    company: "Jobicy",
    location: { kind: "countries", countries: ["CA", "DE", "NO", "US"] },
    seniority: ["Senior"],
    salary: { min: 190000, max: 255000, currency: "USD", period: "annual" },
    publishedAt: new Date("2026-12-08T06:16:05.000Z"),
    expiresAt: new Date("2026-12-19T12:00:00Z"),
  });
  expect(description).toContain("EnCharge AI is a leader in advanced AI hardware");
});

test("non-tech and no-longer-remote vacancies are dropped", async () => {
  const nonTech = editFixture(list, {
    items: [{ ...JSON.parse(list).items[0], title: "Account Executive" }],
  });
  await expect(collect(nonTech)).resolves.toEqual([]);

  await expect(collect(list, editFixture(detail, { remote: false }))).resolves.toEqual([]);
});

test("missing pay and unknown or worldwide locations are handled", async () => {
  const withoutPay = editFixture(detail, {
    salary_min: null,
    salary_max: null,
    salary_currency: null,
  });
  expect((await collect(list, withoutPay))[0]?.salary).toBeNull();

  const unknown = editFixture(detail, { location: "Remote", country: null });
  expect((await collect(list, unknown))[0]?.location).toEqual({ kind: "unknown" });

  const worldwide = editFixture(detail, { location: "Worldwide", country: null });
  expect((await collect(list, worldwide))[0]?.location).toEqual({ kind: "worldwide" });
});

test("bare Remote is unknown even when the API supplies a fallback country", async () => {
  const bareRemote = editFixture(detail, { location: "Remote", country: "US" });

  expect((await collect(list, bareRemote))[0]?.location).toEqual({ kind: "unknown" });
});

test("a non-JSON detail reports the Level format error", async () => {
  await expect(collect(list, "<html>Unavailable</html>")).rejects.toThrow(
    "Level changed its job format",
  );
});

test("one unavailable detail does not discard the other Level jobs", async () => {
  const twoJobs = {
    ...JSON.parse(list),
    items: [
      JSON.parse(list).items[0],
      { ...JSON.parse(list).items[0], id: "unavailable", title: "Another Engineer" },
    ],
  };

  const found = await collectLevelJobs(async (input) => {
    const url = new URL(input);
    if (url.pathname === "/api/v1/jobs") return JSON.stringify(twoJobs);
    if (url.pathname === `/api/v1/jobs/${jobId}`) return detail;
    if (url.pathname === "/api/v1/jobs/unavailable") throw new Error("503 from Level");
    throw new Error(`Unexpected request: ${input}`);
  });

  expect(found.map((job) => job.externalId)).toEqual([jobId]);
});

test("an empty list and changed response formats are handled", async () => {
  await expect(collect('{"items":[]}')).resolves.toEqual([]);
  await expect(collect("<html>Unavailable</html>")).rejects.toThrow();
  await expect(collect('{"items":[{"foo":1}]}')).rejects.toThrow("Level changed its job format");
  await expect(collect(list, '{"foo":1}')).rejects.toThrow("Level changed its job format");
});
