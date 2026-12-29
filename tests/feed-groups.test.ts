import { describe, expect, test } from "vitest";
import { buildFeed, type Feed, type FeedFilters, type FeedJob } from "@/jobs/feed";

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

function on(day: number): Date {
  return new Date(`2026-12-${String(day).padStart(2, "0")}T00:00:00Z`);
}

const user = { country: "KG", skills: ["React", "TypeScript", "Node.js"] };
const all: FeedFilters = { query: "", country: "KG", verdicts: [], seniority: [], sort: "new" };

function grouped(source: FeedJob[], filters: Partial<FeedFilters> = {}): Feed {
  return buildFeed(source, user, { ...all, ...filters }, { group: true });
}

function summary(feed: Feed): Array<[string, string[] | undefined]> {
  return feed.items.map((item) => [
    item.job.externalId,
    item.variants?.map((variant) => variant.job.externalId),
  ]);
}

const sk = (name: string, required = true) => ({ name, required });
// Rows of one card share most skill names; which of them are required sets the verdict.
const opt = (name: string) => sk(name, false);
const fitSkills = [sk("React"), sk("TypeScript"), sk("Node.js"), opt("Go"), opt("Rust")];
const maybeSkills = [sk("React"), sk("TypeScript"), sk("Node.js"), sk("Go"), sk("Rust")];
const noSkills = [
  opt("React"),
  opt("TypeScript"),
  opt("Node.js"),
  sk("Go"),
  sk("Rust"),
  sk("Kafka"),
];

const salary = (amount: number) => ({
  min: amount,
  max: amount,
  currency: "USD",
  period: "annual",
});

const legalFormCases: Array<[string, string, string]> = [
  ["inc", "Acme Inc", "Acme"],
  ["llc", "Acme LLC", "Acme"],
  ["ltd", "Acme Ltd", "Acme"],
  ["limited", "Acme Limited", "Acme"],
  ["gmbh", "Acme GmbH", "Acme"],
  ["corp", "Acme Corp", "Acme"],
  ["corporation", "Acme Corporation", "Acme"],
  ["plc", "Acme PLC", "Acme"],
  ["ag", "Acme AG", "Acme"],
  ["bv", "Acme BV", "Acme"],
  ["sas", "Acme SAS", "Acme"],
  ["srl", "Acme Srl", "Acme"],
  ["ооо", "ООО Ромашка", "Ромашка"],
  ["оао", "ОАО Ромашка", "Ромашка"],
  ["зао", "ЗАО Ромашка", "Ромашка"],
  ["пао", "ПАО Ромашка", "Ромашка"],
  ["ао", "АО Ромашка", "Ромашка"],
  ["ип", "ИП Ромашка", "Ромашка"],
  ["осоо", "ОсОО Ромашка", "Ромашка"],
  ["тоо", "ТОО Ромашка", "Ромашка"],
];

describe("group key", () => {
  test("groups by company key across case, ё/е, punctuation, spacing and legal forms", () => {
    const jobs = [
      makeJob({
        id: "acme-old",
        company: "Acme, Inc.",
        title: "React Developer",
        publishedAt: on(1),
      }),
      makeJob({
        id: "acme-new",
        company: "  ACME  ",
        title: "react developer",
        publishedAt: on(2),
      }),
      makeJob({
        id: "rom-old",
        company: "ООО «Ромашка»",
        title: "React Developer",
        publishedAt: on(3),
      }),
      makeJob({ id: "rom-new", company: "ромашка", title: "React Developer", publishedAt: on(4) }),
      makeJob({ id: "yo-old", company: "Ёлка", title: "React Developer", publishedAt: on(5) }),
      makeJob({ id: "yo-new", company: "Елка", title: "React Developer", publishedAt: on(6) }),
    ];

    expect(summary(grouped(jobs))).toEqual([
      ["yo-new", ["yo-old"]],
      ["rom-new", ["rom-old"]],
      ["acme-new", ["acme-old"]],
    ]);
  });

  test.each(legalFormCases)("ignores the legal form %s", (_form, withForm, base) => {
    const jobs = [
      makeJob({ id: "legal", company: withForm }),
      makeJob({ id: "base", company: base }),
    ];

    expect(summary(grouped(jobs))).toEqual([["base", ["legal"]]]);
  });

  test("does not strip a legal form inside a longer word", () => {
    const jobs = [
      makeJob({ id: "incognia-a", company: "Incognia", publishedAt: on(3) }),
      makeJob({ id: "incognia-b", company: "incognia", publishedAt: on(2) }),
      makeJob({ id: "gnia", company: "Gnia", publishedAt: on(1) }),
      makeJob({ id: "ognia", company: "Ognia", publishedAt: on(4) }),
    ];

    expect(summary(grouped(jobs))).toEqual([
      ["ognia", undefined],
      ["incognia-a", ["incognia-b"]],
      ["gnia", undefined],
    ]);
  });

  test.each([
    "",
    "   ",
    "Inc.",
    "ООО",
    "«»",
    "unknown",
    "Unknown",
    "confidential",
    "Stealth",
    "не указан",
    "Не указан",
  ])("never groups an empty, key-empty or placeholder company %j", (company) => {
    const jobs = [
      makeJob({ id: "control-old", company: "Acme", publishedAt: on(1) }),
      makeJob({ id: "control-new", company: "Acme", publishedAt: on(2) }),
      makeJob({ id: "placeholder-old", company, publishedAt: on(3) }),
      makeJob({ id: "placeholder-new", company, publishedAt: on(4) }),
    ];

    expect(summary(grouped(jobs))).toEqual([
      ["placeholder-new", undefined],
      ["placeholder-old", undefined],
      ["control-new", ["control-old"]],
    ]);
  });

  test("groups titles across case, punctuation and spaces while +, # and letters stay distinct", () => {
    const jobs = [
      makeJob({ id: "cpp-new", title: "C++ Developer", publishedAt: on(5) }),
      makeJob({ id: "cpp-old", title: "c++   developer!", publishedAt: on(4) }),
      makeJob({ id: "csharp-new", title: "C# Developer", publishedAt: on(3) }),
      makeJob({ id: "csharp-old", title: "c# developer", publishedAt: on(2) }),
      makeJob({ id: "c", title: "C Developer", publishedAt: on(1) }),
    ];

    expect(summary(grouped(jobs))).toEqual([
      ["cpp-new", ["cpp-old"]],
      ["csharp-new", ["csharp-old"]],
      ["c", undefined],
    ]);
  });

  test("groups titles across punctuation and extra spaces", () => {
    const jobs = [
      makeJob({ id: "react-new", title: "React (Developer)", publishedAt: on(4) }),
      makeJob({ id: "react-mid", title: "react, developer", publishedAt: on(3) }),
      makeJob({ id: "react-old", title: "REACT   developer", publishedAt: on(2) }),
    ];

    expect(summary(grouped(jobs))).toEqual([["react-new", ["react-mid", "react-old"]]]);
  });

  test("keeps digits and level words in the title key", () => {
    const jobs = [
      makeJob({ id: "eng2-new", title: "Engineer 2", publishedAt: on(10) }),
      makeJob({ id: "eng2-old", title: "engineer 2", publishedAt: on(9) }),
      makeJob({ id: "eng3", title: "Engineer 3", publishedAt: on(8) }),
      makeJob({ id: "engii-new", title: "Engineer II", publishedAt: on(7) }),
      makeJob({ id: "engii-old", title: "Engineer II", publishedAt: on(6) }),
      makeJob({ id: "engiii", title: "Engineer III", publishedAt: on(5) }),
      makeJob({ id: "seniorx-new", title: "Senior X", publishedAt: on(4) }),
      makeJob({ id: "seniorx-old", title: "Senior X", publishedAt: on(3) }),
      makeJob({ id: "x", title: "X", publishedAt: on(2) }),
    ];

    expect(summary(grouped(jobs))).toEqual([
      ["eng2-new", ["eng2-old"]],
      ["eng3", undefined],
      ["engii-new", ["engii-old"]],
      ["engiii", undefined],
      ["seniorx-new", ["seniorx-old"]],
      ["x", undefined],
    ]);
  });

  test("groups only when seniority sets match, regardless of order or duplicates", () => {
    const jobs = [
      makeJob({ id: "set-old", seniority: ["Senior", "Lead"], publishedAt: on(1) }),
      makeJob({ id: "set-dup", seniority: ["Lead", "Senior", "Lead"], publishedAt: on(2) }),
      makeJob({ id: "set-new", seniority: ["Lead", "Senior"], publishedAt: on(3) }),
      makeJob({ id: "only-senior", seniority: ["Senior"], publishedAt: on(4) }),
      makeJob({ id: "only-lead", seniority: ["Lead"], publishedAt: on(5) }),
      makeJob({ id: "empty", seniority: [], publishedAt: on(6) }),
    ];

    expect(summary(grouped(jobs))).toEqual([
      ["empty", undefined],
      ["only-lead", undefined],
      ["only-senior", undefined],
      ["set-new", ["set-dup", "set-old"]],
    ]);
  });
});

describe("rows with different skills", () => {
  const named = (names: string[]) => names.map((name) => sk(name));
  // None of these is the user's skill, so every row gets the same verdict and date sets the order.
  const ten = ["Go", "Rust", "Java", "Kafka", "AWS", "SQL", "Git", "Scala", "Ruby", "PHP"];
  const pair = (first: string[], second: string[]) => [
    makeJob({ id: "first", skills: named(first), publishedAt: on(2) }),
    makeJob({ id: "second", skills: named(second), publishedAt: on(1) }),
  ];

  test("stay in one card when 70 percent of the skill names are shared", () => {
    expect(summary(grouped(pair(ten, ten.slice(0, 7))))).toEqual([["first", ["second"]]]);
  });

  test("get separate cards when less than 70 percent are shared", () => {
    expect(summary(grouped(pair(ten, ten.slice(0, 6))))).toEqual([
      ["first", undefined],
      ["second", undefined],
    ]);
  });

  test("get separate cards when only one of them has skills", () => {
    expect(summary(grouped(pair(["React"], [])))).toEqual([
      ["first", undefined],
      ["second", undefined],
    ]);
  });

  test("group the alike rows and leave the different one alone", () => {
    const jobs = [
      makeJob({ id: "billing-new", skills: named(["SQL", "REST"]), publishedAt: on(3) }),
      makeJob({ id: "voice", skills: named(["React", "Java", "AWS"]), publishedAt: on(2) }),
      makeJob({ id: "billing-old", skills: named(["REST", "SQL"]), publishedAt: on(1) }),
    ];

    const feed = grouped(jobs);

    expect(summary(feed)).toEqual([
      ["billing-new", ["billing-old"]],
      ["voice", undefined],
    ]);
    expect(feed.total).toBe(2);
  });
});

describe("filters before grouping", () => {
  test("country visibility removes rows before grouping", () => {
    const jobs = [
      makeJob({
        id: "acme-us",
        company: "Acme",
        location: { kind: "countries", countries: ["US"] },
        workFormat: "office",
        publishedAt: on(2),
      }),
      makeJob({
        id: "acme-kg",
        company: "Acme",
        location: { kind: "countries", countries: ["KG"] },
        workFormat: "office",
        publishedAt: on(1),
      }),
      makeJob({ id: "globex-old", company: "Globex", publishedAt: on(3) }),
      makeJob({ id: "globex-new", company: "Globex", publishedAt: on(4) }),
    ];

    const feed = grouped(jobs, { country: "KG" });

    expect(summary(feed)).toEqual([
      ["globex-new", ["globex-old"]],
      ["acme-kg", undefined],
    ]);
  });

  test("format filter removes rows before grouping", () => {
    const jobs = [
      makeJob({
        id: "acme-office",
        company: "Acme",
        location: { kind: "countries", countries: ["KG"] },
        workFormat: "office",
        publishedAt: on(4),
      }),
      makeJob({ id: "acme-remote", company: "Acme", publishedAt: on(3) }),
      makeJob({ id: "globex-old", company: "Globex", publishedAt: on(1) }),
      makeJob({ id: "globex-new", company: "Globex", publishedAt: on(2) }),
    ];

    expect(summary(grouped(jobs, { formats: ["remote"] }))).toEqual([
      ["acme-remote", undefined],
      ["globex-new", ["globex-old"]],
    ]);
  });

  test("language filter removes rows before grouping", () => {
    const jobs = [
      makeJob({ id: "acme-en", company: "Acme", language: "en", publishedAt: on(4) }),
      makeJob({ id: "acme-ru", company: "Acme", language: "ru", publishedAt: on(3) }),
      makeJob({ id: "globex-old", company: "Globex", language: "ru", publishedAt: on(1) }),
      makeJob({ id: "globex-new", company: "Globex", language: "ru", publishedAt: on(2) }),
    ];

    expect(summary(grouped(jobs, { language: "ru" }))).toEqual([
      ["acme-ru", undefined],
      ["globex-new", ["globex-old"]],
    ]);
  });

  test("search filter removes rows before grouping", () => {
    const jobs = [
      makeJob({
        id: "acme-full",
        company: "Acme, Inc.",
        title: "Developer",
        publishedAt: on(4),
      }),
      makeJob({ id: "acme-short", company: "ACME", title: "Developer", publishedAt: on(5) }),
      makeJob({
        id: "globex-old",
        company: "Globex",
        title: "Incident Developer",
        publishedAt: on(2),
      }),
      makeJob({
        id: "globex-new",
        company: "Globex",
        title: "Incident Developer",
        publishedAt: on(3),
      }),
    ];

    expect(summary(grouped(jobs, { query: "inc" }))).toEqual([
      ["acme-full", undefined],
      ["globex-new", ["globex-old"]],
    ]);
  });

  test("minimum salary filter removes rows before grouping", () => {
    const jobs = [
      makeJob({ id: "acme-unpaid", company: "Acme", salary: null, publishedAt: on(5) }),
      makeJob({ id: "acme-paid", company: "Acme", salary: salary(120000), publishedAt: on(4) }),
      makeJob({ id: "globex-old", company: "Globex", salary: salary(120000), publishedAt: on(2) }),
      makeJob({ id: "globex-new", company: "Globex", salary: salary(120000), publishedAt: on(3) }),
    ];

    expect(summary(grouped(jobs, { minSalary: 100000 }))).toEqual([
      ["acme-paid", undefined],
      ["globex-new", ["globex-old"]],
    ]);
  });

  test("seniority filter runs before grouping", () => {
    const jobs = [
      makeJob({
        id: "acme-old",
        company: "Acme",
        seniority: ["Senior", "Lead"],
        publishedAt: on(1),
      }),
      makeJob({
        id: "acme-new",
        company: "Acme",
        seniority: ["Lead", "Senior"],
        publishedAt: on(2),
      }),
      makeJob({
        id: "globex-mid",
        company: "Globex",
        seniority: ["Mid-level"],
        publishedAt: on(3),
      }),
    ];

    expect(summary(grouped(jobs, { seniority: ["Lead"] }))).toEqual([["acme-new", ["acme-old"]]]);
  });
});

describe("cards", () => {
  test("orders the main row and variants by verdict, country block, date, source and externalId", () => {
    const jobs = [
      makeJob({
        id: "fit-newest",
        company: "Acme",
        source: "telegram",
        publishedAt: on(6),
        skills: fitSkills,
      }),
      makeJob({
        id: "fit-company-z",
        company: "Acme",
        source: "company",
        publishedAt: on(5),
        skills: fitSkills,
      }),
      makeJob({
        id: "fit-him-a",
        company: "Acme",
        source: "himalayas",
        publishedAt: on(5),
        skills: fitSkills,
      }),
      makeJob({
        id: "fit-him-b",
        company: "Acme",
        source: "himalayas",
        publishedAt: on(5),
        skills: fitSkills,
      }),
      makeJob({
        id: "fit-old",
        company: "Acme",
        source: "himalayas",
        publishedAt: on(1),
        skills: fitSkills,
      }),
      makeJob({
        id: "maybe-newest",
        company: "Acme",
        publishedAt: on(10),
        skills: maybeSkills,
      }),
      makeJob({
        id: "no-open",
        company: "Acme",
        publishedAt: on(2),
        skills: noSkills,
      }),
      makeJob({
        id: "no-blocked",
        company: "Acme",
        source: "company",
        location: { kind: "countries", countries: ["US"] },
        publishedAt: on(20),
        skills: fitSkills,
      }),
    ];

    const feed = grouped(jobs);

    expect(summary(feed)).toEqual([
      [
        "fit-newest",
        [
          "fit-company-z",
          "fit-him-a",
          "fit-him-b",
          "fit-old",
          "maybe-newest",
          "no-open",
          "no-blocked",
        ],
      ],
    ]);
    expect(feed.items[0]?.result.verdict).toBe("fit");
    expect(feed.items[0]?.variants?.map((variant) => variant.result.verdict)).toEqual([
      "fit",
      "fit",
      "fit",
      "fit",
      "maybe",
      "no",
      "no",
    ]);
  });

  test("keeps rows with different locations in one card with their own verdicts", () => {
    const jobs = [
      makeJob({
        id: "de",
        company: "Acme",
        location: { kind: "countries", countries: ["DE"] },
        publishedAt: on(2),
        skills: fitSkills,
      }),
      makeJob({
        id: "us",
        company: "Acme",
        location: { kind: "countries", countries: ["US"] },
        publishedAt: on(1),
        skills: fitSkills,
      }),
    ];

    const feed = grouped(jobs, { country: "US" });

    expect(summary(feed)).toEqual([["us", ["de"]]]);
    expect(feed.items[0]?.result.verdict).toBe("fit");
    expect(feed.items[0]?.result.countryBlocked).toBe(false);
    expect(feed.items[0]?.variants?.[0]?.result.verdict).toBe("no");
    expect(feed.items[0]?.variants?.[0]?.result.countryBlocked).toBe(true);
  });

  test("uses the main row verdict for counts and the verdict filter", () => {
    const jobs = [
      makeJob({ id: "fit", company: "Acme", publishedAt: on(1), skills: fitSkills }),
      makeJob({ id: "no", company: "Acme", publishedAt: on(3), skills: noSkills }),
    ];

    const allCards = grouped(jobs);
    expect(summary(allCards)).toEqual([["fit", ["no"]]]);
    expect(allCards.verdictCounts).toEqual({ fit: 1, maybe: 0, no: 0 });

    const noCards = grouped(jobs, { verdicts: ["no"] });
    expect(summary(noCards)).toEqual([]);
    expect(noCards.verdictCounts).toEqual({ fit: 1, maybe: 0, no: 0 });

    const fitCards = grouped(jobs, { verdicts: ["fit"] });
    expect(summary(fitCards)).toEqual([["fit", ["no"]]]);
    expect(fitCards.verdictCounts).toEqual({ fit: 1, maybe: 0, no: 0 });
  });

  test("total counts cards visible in the country before the other filters", () => {
    const jobs = [
      makeJob({ id: "acme-old", company: "Acme", publishedAt: on(1) }),
      makeJob({ id: "acme-new", company: "Acme", publishedAt: on(2) }),
      makeJob({ id: "globex", company: "Globex", publishedAt: on(3) }),
      makeJob({
        id: "hidden",
        company: "Initech",
        location: { kind: "countries", countries: ["US"] },
        workFormat: "office",
        publishedAt: on(4),
      }),
    ];

    const feed = grouped(jobs, { query: "no-such-job" });

    expect(feed.total).toBe(2);
    expect(feed.items).toEqual([]);
  });

  test("topMissing counts each card once using its main row", () => {
    const jobs = [
      makeJob({
        id: "acme-fit",
        company: "Acme",
        publishedAt: on(4),
        skills: [sk("React"), sk("TypeScript"), sk("Node.js"), sk("Docker", false)],
      }),
      makeJob({
        id: "acme-no",
        company: "Acme",
        publishedAt: on(5),
        skills: [sk("React"), sk("TypeScript"), sk("Node.js"), sk("Docker"), sk("Go")],
      }),
      makeJob({
        id: "globex-main",
        company: "Globex",
        publishedAt: on(3),
        skills: [sk("React"), sk("Go"), sk("SQL", false)],
      }),
      makeJob({
        id: "globex-other",
        company: "Globex",
        publishedAt: on(2),
        skills: [sk("React", false), sk("Go"), sk("SQL")],
      }),
    ];

    const feed = grouped(jobs);

    expect(summary(feed)).toEqual([
      ["acme-fit", ["acme-no"]],
      ["globex-main", ["globex-other"]],
    ]);
    expect(feed.topMissing).toEqual([
      { name: "Docker", count: 1 },
      { name: "Go", count: 1 },
      { name: "SQL", count: 1 },
    ]);
  });

  test("sorts cards by the main row under fit, new and salary sort rules", () => {
    const jobs = [
      makeJob({
        id: "a-fit",
        company: "Acme",
        title: "Developer",
        publishedAt: on(1),
        salary: salary(100000),
        skills: fitSkills,
      }),
      makeJob({
        id: "a-high-newer",
        company: "Acme",
        title: "Developer",
        publishedAt: on(8),
        salary: salary(500000),
        skills: maybeSkills,
      }),
      makeJob({
        id: "b-maybe",
        company: "Globex",
        title: "Engineer",
        publishedAt: on(5),
        salary: salary(300000),
        skills: maybeSkills,
      }),
      makeJob({
        id: "c-no",
        company: "Initech",
        title: "Developer",
        publishedAt: on(10),
        salary: salary(150000),
        skills: noSkills,
      }),
    ];

    expect(grouped(jobs, { sort: "fit" }).items.map((item) => item.job.externalId)).toEqual([
      "a-fit",
      "b-maybe",
      "c-no",
    ]);
    expect(grouped(jobs, { sort: "new" }).items.map((item) => item.job.externalId)).toEqual([
      "c-no",
      "b-maybe",
      "a-fit",
    ]);
    expect(grouped(jobs, { sort: "salary" }).items.map((item) => item.job.externalId)).toEqual([
      "b-maybe",
      "c-no",
      "a-fit",
    ]);
    expect(summary(grouped(jobs))).toEqual([
      ["c-no", undefined],
      ["b-maybe", undefined],
      ["a-fit", ["a-high-newer"]],
    ]);
  });
});

describe("ungrouped and input safety", () => {
  test("group off, explicit or omitted, keeps one item per row as today", () => {
    const jobs = [
      makeJob({ id: "acme-old", company: "Acme, Inc.", publishedAt: on(1), skills: fitSkills }),
      makeJob({ id: "acme-new", company: "ACME", publishedAt: on(3), skills: noSkills }),
      makeJob({ id: "globex", company: "Globex", publishedAt: on(2) }),
    ];

    const today = buildFeed(jobs, user, all);
    const off = buildFeed(jobs, user, all, { group: false });

    expect(off).toEqual(today);
    expect(summary(today)).toEqual([
      ["acme-new", undefined],
      ["globex", undefined],
      ["acme-old", undefined],
    ]);
    expect(today.total).toBe(3);
    expect(today.verdictCounts).toEqual({ fit: 1, maybe: 1, no: 1 });
  });

  test("does not change the input array or its jobs when grouping", () => {
    const jobs = [
      makeJob({
        id: "a-old",
        company: "Acme, Inc.",
        title: "React Developer",
        seniority: ["Lead", "Senior"],
        source: "company",
        publishedAt: on(1),
      }),
      makeJob({
        id: "a-new",
        company: "ACME",
        title: "react developer",
        seniority: ["Senior", "Lead"],
        publishedAt: on(3),
      }),
      makeJob({ id: "b", company: "Globex", publishedAt: on(2) }),
    ];
    const before = structuredClone(jobs);

    buildFeed(jobs, user, all, { group: true });

    expect(jobs).toEqual(before);
  });
});
