import { describe, expect, test } from "vitest";
import { openDatabase } from "@/db/client";
import { buildFeed, type FeedFilters, type FeedJob, loadFeedJobs } from "@/jobs/feed";
import type { Job } from "@/jobs/job";
import { saveJobs } from "@/jobs/store";
import { updateJobSkills } from "@/skills/store";

function makeJob(over: Partial<FeedJob> & { id: string }): FeedJob {
  const { id, ...rest } = over;
  return {
    source: "himalayas",
    externalId: id,
    url: `https://example.com/${id}`,
    title: "Developer",
    company: "Acme",
    description: "",
    location: { kind: "worldwide" },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-12-01T00:00:00Z"),
    expiresAt: new Date("2027-01-01T00:00:00Z"),
    skills: [],
    ...rest,
  };
}

const user = { country: "KG", skills: ["React", "TypeScript", "Node.js"] };
const all: FeedFilters = { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" };

const fit = makeJob({
  id: "fit",
  title: "React Developer",
  company: "Acme",
  skills: [
    { name: "React", required: true },
    { name: "TypeScript", required: true },
    { name: "Node.js", required: true },
  ],
  publishedAt: new Date("2026-12-02T00:00:00Z"),
});
const maybe = makeJob({
  id: "maybe",
  title: "Backend Engineer",
  company: "Globex Corp",
  seniority: ["Mid-level"],
  skills: [
    { name: "React", required: true },
    { name: "Go", required: true },
    { name: "SQL", required: false },
  ],
  publishedAt: new Date("2026-12-05T00:00:00Z"),
});
const blocked = makeJob({
  id: "blocked",
  title: "React Native Engineer",
  company: "Initech",
  location: { kind: "countries", countries: ["US", "CA"] },
  skills: [{ name: "React", required: true }],
  publishedAt: new Date("2026-12-03T00:00:00Z"),
});
const jobs = [fit, maybe, blocked];

function ids(filters: Partial<FeedFilters>, source = jobs): string[] {
  return buildFeed(source, user, { ...all, ...filters }).items.map((item) => item.job.externalId);
}

describe("search", () => {
  test("an empty or blank query keeps every job", () => {
    expect(ids({ query: "" })).toHaveLength(3);
    expect(ids({ query: "   " })).toHaveLength(3);
  });

  test("ignores letter case in the title and in the company", () => {
    expect(ids({ query: "REACT developer" })).toEqual(["fit"]);
    expect(ids({ query: "globex" })).toEqual(["maybe"]);
  });

  test("finds a part of a word", () => {
    expect(ids({ query: "eng" }).sort()).toEqual(["blocked", "maybe"]);
    expect(ids({ query: "nitec" })).toEqual(["blocked"]);
  });

  test("every word must match, in any order, across title and company", () => {
    expect(ids({ query: "acme react" })).toEqual(["fit"]);
    expect(ids({ query: "corp backend" })).toEqual(["maybe"]);
    expect(ids({ query: "react globex" })).toEqual([]);
  });

  test("extra spaces do not matter", () => {
    expect(ids({ query: "  react    developer " })).toEqual(["fit"]);
  });

  test("accents do not matter", () => {
    const cafe = makeJob({ id: "cafe", title: "Ingénieur", company: "Café Co" });
    expect(ids({ query: "ingenieur" }, [cafe])).toEqual(["cafe"]);
    expect(ids({ query: "cafe" }, [cafe])).toEqual(["cafe"]);
  });

  test("symbols are plain text, not a pattern", () => {
    const cpp = makeJob({ id: "cpp", title: "C++ Developer" });
    const dotnet = makeJob({ id: "net", title: ".NET Developer" });
    const other = makeJob({ id: "other", title: "Cat Developer" });
    expect(ids({ query: "c++" }, [cpp, dotnet, other])).toEqual(["cpp"]);
    expect(ids({ query: ".net" }, [cpp, dotnet, other])).toEqual(["net"]);
    expect(ids({ query: "(" }, [cpp, dotnet, other])).toEqual([]);
  });

  test("does not search the description", () => {
    const job = makeJob({ id: "d", title: "Developer", description: "We love Rust" });
    expect(ids({ query: "rust" }, [job])).toEqual([]);
  });

  test("finds nothing for an unknown word", () => {
    expect(ids({ query: "zzzz" })).toEqual([]);
  });
});

describe("filters", () => {
  test("the verdict filter keeps only the chosen verdicts", () => {
    expect(ids({ verdicts: ["fit"] })).toEqual(["fit"]);
    expect(ids({ verdicts: ["maybe", "no"] }).sort()).toEqual(["blocked", "maybe"]);
  });

  test("the country comes from the filter, not from the user's skills", () => {
    const inUs = buildFeed(jobs, user, { ...all, country: "US" });
    const blockedItem = inUs.items.find((item) => item.job.externalId === "blocked");
    expect(blockedItem?.result.countryBlocked).toBe(false);
    expect(ids({ country: "KG", verdicts: ["no"] })).toEqual(["blocked"]);
    expect(ids({ country: "US", verdicts: ["no"] })).toEqual([]);
  });

  test("the seniority filter keeps jobs with any chosen level", () => {
    expect(ids({ seniority: ["Mid-level"] })).toEqual(["maybe"]);
    expect(ids({ seniority: ["Mid-level", "Senior"] })).toHaveLength(3);
  });

  test("search and filters work together", () => {
    expect(ids({ query: "e", verdicts: ["fit", "maybe"] }).sort()).toEqual(["fit", "maybe"]);
    expect(ids({ query: "e", seniority: ["Mid-level"] })).toEqual(["maybe"]);
    expect(ids({ query: "react", verdicts: ["fit"], seniority: ["Mid-level"] })).toEqual([]);
  });
});

describe("result", () => {
  test("every item carries its verdict", () => {
    const feed = buildFeed(jobs, user, all);
    const byId = new Map(feed.items.map((item) => [item.job.externalId, item.result.verdict]));
    expect(byId.get("fit")).toBe("fit");
    expect(byId.get("maybe")).toBe("maybe");
    expect(byId.get("blocked")).toBe("no");
  });

  test("newest first by default", () => {
    expect(ids({})).toEqual(["maybe", "blocked", "fit"]);
  });

  test("best match first puts fit before maybe before no, newest first inside a group", () => {
    const second = makeJob({
      id: "fit2",
      title: "TS Dev",
      skills: [
        { name: "TypeScript", required: true },
        { name: "React", required: true },
        { name: "Node.js", required: true },
      ],
      publishedAt: new Date("2026-12-04T00:00:00Z"),
    });
    expect(ids({ sort: "fit" }, [...jobs, second])).toEqual(["fit2", "fit", "maybe", "blocked"]);
  });

  test("total counts all jobs, whatever the filters", () => {
    expect(buildFeed(jobs, user, { ...all, query: "zzz" }).total).toBe(3);
  });

  test("verdict counts follow search and level but not the verdict filter", () => {
    const feed = buildFeed(jobs, user, { ...all, verdicts: ["fit"] });
    expect(feed.verdictCounts).toEqual({ fit: 1, maybe: 1, no: 1 });
    const searched = buildFeed(jobs, user, { ...all, query: "react", verdicts: ["fit"] });
    expect(searched.verdictCounts).toEqual({ fit: 1, maybe: 0, no: 1 });
  });

  test("lists every level found, sorted by how often it appears", () => {
    const feed = buildFeed(jobs, user, all);
    expect(feed.seniorities).toEqual(["Senior", "Mid-level"]);
  });

  test("an empty list gives an empty feed", () => {
    expect(buildFeed([], user, all)).toEqual({
      items: [],
      total: 0,
      verdictCounts: { fit: 0, maybe: 0, no: 0 },
      seniorities: [],
      topMissing: [],
    });
  });
});

describe("loadFeedJobs", () => {
  test("joins each stored job with its found skills", async () => {
    const db = await openDatabase();
    const job: Job = {
      source: "himalayas",
      externalId: "a",
      url: "https://example.com/a",
      title: "Full-stack Developer",
      company: "Acme",
      description: "We need React and TypeScript.",
      location: { kind: "worldwide" },
      seniority: ["Senior"],
      salary: null,
      publishedAt: new Date("2026-12-01T00:00:00Z"),
      expiresAt: new Date("2027-01-01T00:00:00Z"),
    };
    const bare: Job = { ...job, externalId: "b", title: "Manager", description: "Lead people." };
    await saveJobs(db, [job, bare]);
    await updateJobSkills(db);

    const loaded = await loadFeedJobs(db);

    expect(loaded).toHaveLength(2);
    const a = loaded.find((item) => item.externalId === "a");
    expect(a?.title).toBe("Full-stack Developer");
    expect(a?.skills.map((skill) => skill.name)).toEqual(
      expect.arrayContaining(["React", "TypeScript"]),
    );
    expect(loaded.find((item) => item.externalId === "b")?.skills).toEqual([]);
  });
});

describe("topMissing", () => {
  const sk = (name: string, required = true) => ({ name, required });
  const gaps = (source: FeedJob[], filters: Partial<FeedFilters> = {}) =>
    buildFeed(source, user, { ...all, ...filters }).topMissing;

  test("counts each missing skill once per job, required and optional together", () => {
    const a = makeJob({ id: "a", skills: [sk("Go"), sk("Docker", false), sk("React")] });
    const b = makeJob({ id: "b", skills: [sk("Go", false), sk("Docker")] });
    const c = makeJob({ id: "c", skills: [sk("Go"), sk("Go", false)] });
    expect(gaps([a, b, c])).toEqual([
      { name: "Go", count: 3 },
      { name: "Docker", count: 2 },
    ]);
  });

  test("never lists skills the user has", () => {
    const a = makeJob({ id: "a", skills: [sk("React"), sk("TypeScript"), sk("Rust")] });
    expect(gaps([a])).toEqual([{ name: "Rust", count: 1 }]);
  });

  test("ties go alphabetically and the list holds at most 8 skills", () => {
    const names = ["Zig", "Ada", "Lua", "Perl", "Rust", "Dart", "Java", "Ruby", "Scala", "Elixir"];
    const a = makeJob({ id: "a", skills: names.map((name) => sk(name)) });
    const result = gaps([a]);
    expect(result).toHaveLength(8);
    expect(result.map((entry) => entry.name)).toEqual([
      "Ada",
      "Dart",
      "Elixir",
      "Java",
      "Lua",
      "Perl",
      "Ruby",
      "Rust",
    ]);
  });

  test("skips jobs blocked by the country", () => {
    const open = makeJob({ id: "o", skills: [sk("Go")] });
    const closed = makeJob({
      id: "c",
      location: { kind: "countries", countries: ["US"] },
      skills: [sk("Go"), sk("Rust")],
    });
    expect(gaps([open, closed])).toEqual([{ name: "Go", count: 1 }]);
  });

  test("follows search and seniority but not the verdict filter", () => {
    const a = makeJob({ id: "a", title: "Alpha", seniority: ["Senior"], skills: [sk("Go")] });
    const b = makeJob({ id: "b", title: "Beta", seniority: ["Junior"], skills: [sk("Rust")] });
    expect(gaps([a, b], { query: "alpha" })).toEqual([{ name: "Go", count: 1 }]);
    expect(gaps([a, b], { seniority: ["Junior"] })).toEqual([{ name: "Rust", count: 1 }]);
    expect(gaps([a, b], { verdicts: ["fit"] })).toHaveLength(2);
  });

  test("is empty when nothing is missing", () => {
    expect(gaps([])).toEqual([]);
    expect(gaps([makeJob({ id: "a", skills: [sk("React")] })])).toEqual([]);
  });
});
