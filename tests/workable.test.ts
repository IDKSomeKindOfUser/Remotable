import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectCompanySites } from "@/sources/company-sites";

test("collects remote engineering jobs and all listed countries from Workable", async () => {
  const fixture = readFileSync("tests/fixtures/workable-hospitable.json", "utf8");
  const jobs = await collectCompanySites(async (url) => {
    if (url === "https://www.workable.com/api/accounts/hospitable?details=true") return fixture;
    throw new Error("offline");
  });
  expect(jobs.map((job) => job.externalId).sort()).toEqual([
    "workable:hospitable:A0F082F91A",
    "workable:hospitable:A2091F150C",
  ]);
  expect(jobs.find((job) => job.externalId.endsWith("A2091F150C"))).toMatchObject({
    source: "company",
    company: "Hospitable",
    location: { kind: "countries", countries: ["DE", "GB", "NL", "US"] },
    publishedAt: new Date("2026-11-18"),
  });
});
