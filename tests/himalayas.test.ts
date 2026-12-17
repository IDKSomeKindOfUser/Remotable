import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectHimalayas } from "@/sources/himalayas";

const page = readFileSync(new URL("fixtures/himalayas.json", import.meta.url), "utf8");
const empty = JSON.stringify({ totalCount: 6, jobs: [] });

const pageNumber = (url: string) => Number(new URL(url).searchParams.get("page"));
const firstPageOnly = async (url: string) => (pageNumber(url) === 1 ? page : empty);

test("a job is converted to the common format", async () => {
  const found = await collectHimalayas(firstPageOnly);

  expect(found.find((job) => job.company === "Consensys")).toEqual({
    source: "himalayas",
    externalId: "https://himalayas.app/companies/consensys-io/jobs/engineering-manager-rewards",
    url: "https://himalayas.app/companies/consensys-io/jobs/engineering-manager-rewards?utm_source=api",
    title: "Engineering Manager, Rewards",
    company: "Consensys",
    description:
      "Please note that we are unable to consider applications from candidates based in France, Italy, or Germany for this r",
    location: { kind: "countries", countries: ["AF", "KG", "TR"] },
    seniority: ["Mid"],
    salary: { min: 185000, max: 261000, currency: "USD", period: "annual" },
    publishedAt: new Date("2026-12-09T21:11:14Z"),
    expiresAt: new Date("2027-02-07T21:11:12Z"),
    logo: "https://cdn-images.himalayas.app/9r9jqvxywz8w3ljxty374dk9njep",
  });
});

test("a job without country restrictions is open to the whole world", async () => {
  const found = await collectHimalayas(firstPageOnly);

  expect(found.find((job) => job.company === "Motu Novu LLC")?.location).toEqual({
    kind: "worldwide",
  });
});

test("a job without pay has no salary", async () => {
  const found = await collectHimalayas(firstPageOnly);

  expect(found.find((job) => job.title === "AI Engineer")?.salary).toBeNull();
});

test("only tech jobs are kept, each of them once", async () => {
  const found = await collectHimalayas(firstPageOnly);

  expect(found.map((job) => job.title).sort()).toEqual([
    "AI Engineer",
    "Engineering Manager, Rewards",
    "Front-End Developer (Flex-Time) (Remote/Global)",
    "Fullstack Engineer (AI Product)",
  ]);
});

test("a short page is not the last one: reading goes on until an empty page", async () => {
  const pages: number[] = [];
  await collectHimalayas(async (url) => {
    pages.push(pageNumber(url));
    return pageNumber(url) <= 3 ? page : empty;
  });

  expect(Math.max(...pages)).toBe(4);
});

test("one broken job does not spoil the rest", async () => {
  const response = JSON.parse(page);
  response.jobs[0].guid = null;
  const found = await collectHimalayas(async (url) =>
    pageNumber(url) === 1 ? JSON.stringify(response) : empty,
  );

  expect(found).toHaveLength(3);
});

test("a changed response format is reported as an error", async () => {
  await expect(collectHimalayas(async () => '{"results": []}')).rejects.toThrow();
});

test("a People or HR role is dropped even under a tech category", async () => {
  const response = JSON.parse(page);
  const base = response.jobs.find((job: { title: string }) => job.title === "AI Engineer");
  const variant = (guid: string, title: string) => ({
    ...base,
    guid,
    title,
    parentCategories: ["Data Science", "Developer"],
  });
  response.jobs = [
    variant("people-ai", "Head of People AI & Automation"),
    variant("hr-ops", "HR Operations Lead"),
    variant("recruiter", "Technical Recruiter"),
    variant("people-systems", "People Systems Engineer"),
    variant("dev", "Desenvolvedor Java Pleno"),
  ];
  const found = await collectHimalayas(async (url) =>
    pageNumber(url) === 1 ? JSON.stringify(response) : empty,
  );

  expect(found.map((job) => job.title).sort()).toEqual([
    "Desenvolvedor Java Pleno",
    "People Systems Engineer",
  ]);
});
