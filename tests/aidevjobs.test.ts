import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectAiDevJobs } from "@/sources/aidevjobs";

const feed = readFileSync(new URL("fixtures/aidevjobs.json", import.meta.url), "utf8");
const redditId = "3cb9d152-3002-448b-863d-d22b7e11301b";

async function collect(body = feed) {
  return collectAiDevJobs(async (input) => {
    const url = new URL(input);
    expect(url.pathname).toBe("/api/v1/jobs");
    expect(url.searchParams.get("workplace")).toBe("remote");
    expect(url.searchParams.get("limit")).toBe("50");
    expect(url.searchParams.get("page")).toBe("1");
    return body;
  });
}

function editJob(id: string, changes: Record<string, unknown>): string {
  const body = JSON.parse(feed);
  body.jobs = body.jobs.map((job: Record<string, unknown>) =>
    job.id === id ? { ...job, ...changes } : job,
  );
  return JSON.stringify(body);
}

test("an AI Dev Jobs vacancy is converted to the common format", async () => {
  const found = await collect();
  const { description, ...job } = found.find((item) => item.externalId === redditId) ?? {
    description: "",
  };

  expect(job).toEqual({
    source: "aidevjobs",
    externalId: redditId,
    url: "https://aidevboard.com/job/3cb9d152-3002-448b-863d-d22b7e11301b",
    title: "Staff Machine Learning Engineer, Ads Measurement",
    company: "Reddit",
    location: { kind: "countries", countries: ["US"] },
    seniority: ["Staff"],
    salary: { min: 230000, max: 322000, currency: "USD", period: "annual" },
    publishedAt: new Date("2026-12-11T15:50:22Z"),
    expiresAt: new Date("2027-01-11T14:32:49.703904Z"),
    logo: "https://www.google.com/s2/favicons?domain=www.reddit.com&sz=128",
  });
  expect(description).toContain("Reddit is a community of communities");
});

test("only tech vacancies are kept", async () => {
  const found = await collect();

  expect(found.map((job) => job.company).sort()).toEqual(["Dataiku", "Reddit", "Stability AI"]);
});

test("a global remote vacancy is worldwide and North America becomes countries", async () => {
  const global = await collect(editJob(redditId, { remote_scope: "global" }));
  expect(global.find((job) => job.externalId === redditId)?.location).toEqual({
    kind: "worldwide",
  });

  const found = await collect();
  expect(found.find((job) => job.company === "Stability AI")?.location).toEqual({
    kind: "countries",
    countries: ["CA", "MX", "US"],
  });
});

test("missing pay and source seniority fallback are handled", async () => {
  const withoutPay = await collect(editJob(redditId, { salary_min: null, salary_max: null }));
  expect(withoutPay.find((job) => job.externalId === redditId)?.salary).toBeNull();

  const fallback = await collect(editJob(redditId, { title: "Machine Learning Engineer" }));
  expect(fallback.find((job) => job.externalId === redditId)?.seniority).toEqual(["Lead"]);
});

test("a short last page does not require has_next", async () => {
  const body = JSON.parse(feed);
  delete body.has_next;

  await expect(collect(JSON.stringify(body))).resolves.toHaveLength(3);
});

test("an empty page and a changed response format are handled", async () => {
  await expect(collect('{"jobs":[],"has_next":false}')).resolves.toEqual([]);
  await expect(collect("<html>Unavailable</html>")).rejects.toThrow();
  await expect(collect('{"jobs":[{"foo":1}],"has_next":false}')).rejects.toThrow(
    "AI Dev Jobs changed its job format",
  );
});
