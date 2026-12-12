import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { collectArbeitnow } from "@/sources/arbeitnow";

const feed = readFileSync(new URL("fixtures/arbeitnow.json", import.meta.url), "utf8");
const gitlabSlug = "remote-senior-backend-engineer-gitlab-orbit-254458";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-12T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

async function collect(body = feed) {
  return collectArbeitnow(async (input) => {
    const url = new URL(input);
    expect(url.pathname).toBe("/api/job-board-api");
    expect(url.searchParams.get("page")).toBe("1");
    return body;
  });
}

function editJob(slug: string, changes: Record<string, unknown>): string {
  const body = JSON.parse(feed);
  body.data = body.data.map((job: Record<string, unknown>) =>
    job.slug === slug ? { ...job, ...changes } : job,
  );
  return JSON.stringify(body);
}

test("an Arbeitnow job is converted to the common format", async () => {
  const found = await collect();
  const { description, ...job } = found.find((item) => item.externalId === gitlabSlug) ?? {
    description: "",
  };

  expect(job).toEqual({
    source: "arbeitnow",
    externalId: gitlabSlug,
    url: "https://www.arbeitnow.co.uk/jobs/companies/gitlab/remote-senior-backend-engineer-gitlab-orbit-254458",
    title: "Senior Backend Engineer, GitLab Orbit",
    company: "gitlab",
    location: { kind: "unknown" },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-12-12T15:55:28Z"),
    expiresAt: new Date("2026-12-19T12:00:00Z"),
  });
  expect(description).toContain("GitLab is the intelligent orchestration platform");
  expect(description).not.toMatch(/<\w|&lt;|&amp;/);
});

test("only remote tech jobs are kept", async () => {
  const found = await collect();

  expect(found.map((job) => job.externalId).sort()).toEqual([
    "remote-ai-research-engineer-178054",
    "remote-senior-backend-engineer-gitlab-orbit-254458",
    "remote-solution-architect-amsterdam-469417",
  ]);
});

test("countries and worldwide locations are read without guessing from remote alone", async () => {
  const found = await collect(editJob(gitlabSlug, { location: "Remote, Germany" }));
  expect(found.find((job) => job.externalId === gitlabSlug)?.location).toEqual({
    kind: "countries",
    countries: ["DE"],
  });

  const worldwide = await collect(editJob(gitlabSlug, { location: "Worldwide" }));
  expect(worldwide.find((job) => job.externalId === gitlabSlug)?.location).toEqual({
    kind: "worldwide",
  });
});

test("an empty page and a changed response format are handled", async () => {
  await expect(collect('{"data":[]}')).resolves.toEqual([]);
  await expect(collect("<html>Unavailable</html>")).rejects.toThrow();
  await expect(collect('{"data":[{"foo":1}]}')).rejects.toThrow("Arbeitnow changed its job format");
});
