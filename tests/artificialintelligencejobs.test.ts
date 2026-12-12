import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { collectArtificialIntelligenceJobs } from "@/sources/artificialintelligencejobs";

const feed = readFileSync(
  new URL("fixtures/artificialintelligencejobs.json", import.meta.url),
  "utf8",
);
const openAiSlug = "openai-software-engineer-workplace-systems-6643b494";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

async function collect(body = feed) {
  return collectArtificialIntelligenceJobs(async (input) => {
    const url = new URL(input);
    expect(url.pathname).toBe("/api/jobs");
    expect(url.searchParams.get("remote")).toBe("true");
    expect(url.searchParams.get("category")).toBe("Engineering");
    expect(url.searchParams.get("limit")).toBe("200");
    expect(url.searchParams.get("offset")).toBe("0");
    return body;
  });
}

function editJob(url: string, changes: Record<string, unknown>): string {
  const body = JSON.parse(feed);
  body.jobs = body.jobs.map((job: Record<string, unknown>) =>
    job.url === url ? { ...job, ...changes } : job,
  );
  return JSON.stringify(body);
}

const openAiUrl = `https://artificialintelligencejobs.co/jobs/${openAiSlug}`;

test("an Artificial Intelligence Jobs vacancy is converted to the common format", async () => {
  const found = await collect();
  const job = found.find((item) => item.externalId === openAiSlug);

  expect(job).toEqual({
    source: "aijobs",
    externalId: openAiSlug,
    url: openAiUrl,
    title: "Software Engineer, Workplace Systems",
    company: "OpenAI",
    description: "",
    location: { kind: "countries", countries: ["US"] },
    seniority: ["Mid"],
    salary: { min: 347000, max: 445000, currency: "USD", period: "annual" },
    publishedAt: new Date("2026-12-11T00:00:00Z"),
    expiresAt: new Date("2026-12-19T12:00:00Z"),
  });
});

test("title seniority wins, missing pay is null, and remote alone is not worldwide", async () => {
  const found = await collect();

  expect(found.find((job) => job.company === "AlphaSense")?.seniority).toEqual(["Staff"]);
  expect(found.find((job) => job.company === "AlphaSense")?.salary).toBeNull();
  expect(
    found.find((job) => job.title === "Senior Airworthiness Engineer - Autonomous Airpower")
      ?.location,
  ).toEqual({ kind: "unknown" });
});

test("Canadian and US dollar salary strings are parsed in thousands", async () => {
  const canadian = await collect(
    editJob(openAiUrl, { salary: "CA$350K – CA$400K • Offers Equity" }),
  );
  expect(canadian.find((job) => job.externalId === openAiSlug)?.salary).toEqual({
    min: 350000,
    max: 400000,
    currency: "CAD",
    period: "annual",
  });
});

test("worldwide wording wins over a conflicting region", async () => {
  const found = await collect(editJob(openAiUrl, { location: "Worldwide", region: "US" }));

  expect(found.find((job) => job.externalId === openAiSlug)?.location).toEqual({
    kind: "worldwide",
  });
});

test("non-tech and non-remote vacancies are dropped", async () => {
  const nonTech = await collect(editJob(openAiUrl, { title: "Account Executive" }));
  expect(nonTech.some((job) => job.externalId === openAiSlug)).toBe(false);

  const office = await collect(editJob(openAiUrl, { remote: false }));
  expect(office.some((job) => job.externalId === openAiSlug)).toBe(false);
});

test("an empty page and a changed response format are handled", async () => {
  await expect(collect('{"jobs":[]}')).resolves.toEqual([]);
  await expect(collect("<html>Unavailable</html>")).rejects.toThrow();
  await expect(collect('{"jobs":[{"foo":1}]}')).rejects.toThrow(
    "Artificial Intelligence Jobs changed its job format",
  );
});
