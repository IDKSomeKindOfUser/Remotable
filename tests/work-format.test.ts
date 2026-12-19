import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { closeDatabase, openDatabase } from "@/db/client";
import { buildFeed, type FeedFilters, type FeedJob, loadFeedJobs } from "@/jobs/feed";
import type { Job, JobLocation, WorkFormat } from "@/jobs/job";
import { listJobs, saveJobs } from "@/jobs/store";
import { judgeJob } from "@/jobs/verdict";
import { collectHimalayas } from "@/sources/himalayas";
import { collectTelegram } from "@/sources/telegram";

const user = { country: "KG", skills: ["React", "TypeScript", "Node.js"] };
const all: FeedFilters = { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" };
const fitSkills = user.skills.map((name) => ({ name, required: true }));
const salary = { min: 50000, max: 70000, currency: "USD", period: "annual" };

function countries(...codes: string[]): JobLocation {
  return { kind: "countries", countries: codes };
}

function makeJob(id: string, fields: Partial<FeedJob> = {}): FeedJob & Job {
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: "React Developer",
    company: "Acme",
    description: "We need React.",
    location: countries("KG"),
    seniority: ["Senior"],
    salary,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
    skills: [],
    ...fields,
  };
}

function feedFor(jobs: FeedJob[], filters: Partial<FeedFilters> = {}) {
  return buildFeed(jobs, user, { ...all, ...filters });
}

function itemIds(feed: ReturnType<typeof buildFeed>): string[] {
  return feed.items.map(({ job }) => job.externalId).sort();
}

const remote = makeJob("remote");
const office = makeJob("office", { workFormat: "office", skills: fitSkills });
const hybrid = makeJob("hybrid", { workFormat: "hybrid" });
const unknown = makeJob("unknown", { workFormat: "unknown" });
const foreignOffice = makeJob("foreign-office", {
  workFormat: "office",
  location: countries("BY"),
  skills: fitSkills,
});

describe("workFormatOf", () => {
  test.each<[Pick<Job, "workFormat">, WorkFormat]>([
    [{}, "remote"],
    [{ workFormat: "office" }, "office"],
    [{ workFormat: "hybrid" }, "hybrid"],
    [{ workFormat: "unknown" }, "unknown"],
  ])("returns %j as %s", async (job, expected) => {
    const { workFormatOf } = await import("@/jobs/job");
    expect(workFormatOf(job)).toBe(expected);
  });
});

describe("feed visibility by country", () => {
  test("keeps a remote job restricted to another country with a blocked verdict", () => {
    const feed = feedFor([makeJob("foreign-remote", { location: countries("BY") })]);

    expect(itemIds(feed)).toEqual(["foreign-remote"]);
    expect(feed.items[0]?.result).toMatchObject({ verdict: "no", countryBlocked: true });
  });

  test.each([
    "office",
    "hybrid",
  ] as const)("shows %s jobs only in the selected country", (format) => {
    const local = makeJob("local", { workFormat: format, location: countries("KG") });
    const foreign = makeJob("foreign", { workFormat: format, location: countries("BY") });

    expect(itemIds(feedFor([local, foreign]))).toEqual(["local"]);
  });

  test("shows an office job when the selected country is second on its list", () => {
    const job = makeJob("two-countries", { workFormat: "office", location: countries("KG", "KZ") });

    expect(itemIds(feedFor([job], { country: "KZ" }))).toEqual(["two-countries"]);
  });

  test.each(["office", "hybrid"] as const)("hides %s jobs without a country list", (format) => {
    const worldwide = makeJob("worldwide", { workFormat: format, location: { kind: "worldwide" } });
    const unstated = makeJob("unstated", { workFormat: format, location: { kind: "unknown" } });

    expect(itemIds(feedFor([worldwide, unstated]))).toEqual([]);
  });

  test("hides an unknown format only when its country list excludes the selected country", () => {
    const foreign = makeJob("foreign", { workFormat: "unknown", location: countries("BY") });
    const worldwide = makeJob("worldwide", {
      workFormat: "unknown",
      location: { kind: "worldwide" },
    });
    const unstated = makeJob("unstated", { workFormat: "unknown", location: { kind: "unknown" } });

    expect(itemIds(feedFor([foreign, unknown, worldwide, unstated]))).toEqual([
      "unknown",
      "unstated",
      "worldwide",
    ]);
  });
});

describe("feed format filter", () => {
  const jobs = [remote, office, hybrid, unknown, foreignOffice];

  test("shows all visible formats when the filter is absent or empty", () => {
    expect(itemIds(feedFor(jobs))).toEqual(["hybrid", "office", "remote", "unknown"]);
    expect(itemIds(feedFor(jobs, { formats: [] }))).toEqual([
      "hybrid",
      "office",
      "remote",
      "unknown",
    ]);
  });

  test("shows only office jobs when office is selected", () => {
    expect(itemIds(feedFor(jobs, { formats: ["office"] }))).toEqual(["office"]);
  });

  test("includes jobs with no format field when remote and hybrid are selected", () => {
    expect(itemIds(feedFor(jobs, { formats: ["remote", "hybrid"] }))).toEqual(["hybrid", "remote"]);
  });

  test("excludes unknown jobs even when unknown is the selected format", () => {
    expect(itemIds(feedFor([unknown], { formats: ["unknown"] }))).toEqual([]);
  });

  test("requires format, search, seniority and salary to match together", () => {
    const jobs = [
      office,
      remote,
      makeJob("wrong-title", { workFormat: "office", title: "Designer", skills: fitSkills }),
      makeJob("wrong-level", { workFormat: "office", seniority: ["Junior"], skills: fitSkills }),
      makeJob("low-salary", {
        workFormat: "office",
        salary: { ...salary, max: 55000 },
        skills: fitSkills,
      }),
    ];

    expect(
      itemIds(
        feedFor(jobs, {
          formats: ["office"],
          query: "react",
          seniority: ["Senior"],
          minSalary: 60000,
        }),
      ),
    ).toEqual(["office"]);
  });
});

describe("feed counts", () => {
  const localMaybe = makeJob("local-maybe", { workFormat: "office" });
  const jobs = [
    office,
    localMaybe,
    foreignOffice,
    remote,
    makeJob("wrong-title", { workFormat: "office", title: "Designer", skills: fitSkills }),
    makeJob("wrong-level", { workFormat: "office", seniority: ["Junior"], skills: fitSkills }),
    makeJob("no-salary", { workFormat: "office", salary: null, skills: fitSkills }),
  ];
  const filters: Partial<FeedFilters> = {
    formats: ["office"],
    query: "react",
    seniority: ["Senior"],
    minSalary: 60000,
    verdicts: ["fit"],
  };

  test("total counts every country-visible job even with all other filters active", () => {
    expect(feedFor(jobs, filters).total).toBe(6);
  });

  test("verdict counts follow country, format, search, seniority and salary before verdict filtering", () => {
    const feed = feedFor(jobs, filters);

    expect(feed.verdictCounts).toEqual({ fit: 1, maybe: 1, no: 0 });
    expect(itemIds(feed)).toEqual(["office"]);
  });

  test("seniorities exclude levels found only on hidden jobs", () => {
    const hidden = { ...foreignOffice, seniority: ["Lead"] };
    const junior = makeJob("junior", { workFormat: "hybrid", seniority: ["Junior"] });

    expect(feedFor([office, localMaybe, junior, hidden], filters).seniorities).toEqual([
      "Senior",
      "Junior",
    ]);
  });

  test("top missing skills exclude skills from hidden jobs", () => {
    const go = { name: "Go", required: true };
    const local = { ...office, skills: [go] };
    const hidden = { ...foreignOffice, skills: [go, { name: "Rust", required: true }] };
    const unlocated = makeJob("unlocated-office", {
      workFormat: "office",
      location: { kind: "unknown" },
      skills: [go],
    });

    expect(feedFor([local, hidden, unlocated]).topMissing).toEqual([{ name: "Go", count: 1 }]);
  });
});

describe("verdicts for office jobs", () => {
  test("an office job in the selected country can be a fit", () => {
    const feed = feedFor([office]);

    expect(itemIds(feed)).toEqual(["office"]);
    expect(feed.items[0]?.result).toMatchObject({ verdict: "fit", countryBlocked: false });
  });

  test("judging a foreign office job directly gives a blocked verdict", () => {
    expect(judgeJob(foreignOffice, user)).toMatchObject({ verdict: "no", countryBlocked: true });
  });
});

describe("stored work formats and cities", () => {
  let db: Awaited<ReturnType<typeof openDatabase>>;
  const { skills: _officeSkills, ...officeJob } = makeJob("stored-office", {
    workFormat: "office",
    city: "Бишкек",
  });
  const { skills: _remoteSkills, ...remoteJob } = makeJob("stored-remote");

  beforeAll(async () => {
    db = await openDatabase();
    await saveJobs(db, [officeJob, remoteJob]);
  });

  afterAll(async () => {
    if (db) await closeDatabase(db);
  });

  test("listJobs reads back an office job unchanged", async () => {
    const jobs = await listJobs(db);

    expect(jobs.find((job) => job.externalId === "stored-office")).toEqual(officeJob);
  });

  test("listJobs omits both optional fields for a remote job without a city", async () => {
    const jobs = await listJobs(db);
    const job = jobs.find((entry) => entry.externalId === "stored-remote");
    if (!job) throw new Error("Stored remote job is missing");

    expect("workFormat" in job).toBe(false);
    expect("city" in job).toBe(false);
  });

  test("loadFeedJobs includes the stored work format and city", async () => {
    const jobs = await loadFeedJobs(db);

    expect(jobs.find((job) => job.externalId === "stored-office")).toMatchObject({
      workFormat: "office",
      city: "Бишкек",
    });
  });
});

describe("work format when a remote source supplies none", () => {
  test("Remoteit jobs omit the field and default to remote", async () => {
    const page = readFileSync(new URL("fixtures/telegram-remoteit.html", import.meta.url), "utf8");
    const jobs = await collectTelegram(async (url) =>
      url === "https://t.me/s/Remoteit" ? page : "<html></html>",
    );
    expect(jobs.map((job) => job.externalId)).toContain("Remoteit/14284");

    expect(jobs.filter((job) => "workFormat" in job)).toEqual([]);
    const { workFormatOf } = await import("@/jobs/job");
    for (const job of jobs) {
      expect(workFormatOf(job)).toBe("remote");
    }
  });

  test("Himalayas jobs omit the field and default to remote", async () => {
    const page = readFileSync(new URL("fixtures/himalayas.json", import.meta.url), "utf8");
    const jobs = await collectHimalayas(async (url) =>
      new URL(url).searchParams.get("page") === "1" ? page : '{"totalCount":6,"jobs":[]}',
    );
    expect(jobs).toHaveLength(4);
    expect(jobs.map((job) => "workFormat" in job)).toEqual([false, false, false, false]);

    const { workFormatOf } = await import("@/jobs/job");
    expect(jobs.map((job) => workFormatOf(job))).toEqual(["remote", "remote", "remote", "remote"]);
  });
});

describe("work format labels", () => {
  test.each<[WorkFormat, string | undefined, "ru" | "en", string]>([
    ["remote", undefined, "ru", "Удалённо"],
    ["remote", "Бишкек", "en", "Remote"],
    ["office", "Бишкек", "ru", "Офис · Бишкек"],
    ["hybrid", "Bishkek", "en", "Hybrid · Bishkek"],
    ["office", undefined, "en", "Office"],
    ["hybrid", undefined, "ru", "Гибрид"],
    ["unknown", "Бишкек", "ru", "Формат не указан"],
    ["unknown", undefined, "en", "Work format not stated"],
  ])("formats %s with city %s in %s as %s", async (format, city, lang, expected) => {
    const { workFormatText } = await import("@/app/_components/format");
    expect(workFormatText(format, city, lang)).toBe(expected);
  });

  test("defaults to English", async () => {
    const { workFormatText } = await import("@/app/_components/format");
    expect(workFormatText("office", "Bishkek")).toBe("Office · Bishkek");
  });
});
