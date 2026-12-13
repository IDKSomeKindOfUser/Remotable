import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectWwr } from "@/sources/wwr";

const feed = readFileSync(new URL("fixtures/wwr.rss", import.meta.url), "utf8");
const sameFeed = async () => feed;

const collected = async (company: string) =>
  (await collectWwr(sameFeed)).find((job) => job.company === company);

test("a job is converted to the common format", async () => {
  const { description, ...job } = (await collected("Juniper Square")) ?? { description: "" };

  expect(job).toEqual({
    source: "wwr",
    externalId: "https://weworkremotely.com/remote-jobs/juniper-square-principal-engineer-india",
    url: expect.stringMatching(
      /^https:\/\/weworkremotely\.com\/remote-jobs\/juniper-square-principal-engineer-india/,
    ),
    title: "Principal Engineer - India",
    company: "Juniper Square",
    location: { kind: "countries", countries: expect.arrayContaining(["KG", "IN", "JP"]) },
    seniority: ["Principal"],
    salary: null,
    publishedAt: new Date("2026-12-03T14:40:16Z"),
    expiresAt: expect.any(Date),
    logo: "https://wwr-pro.s3.amazonaws.com/logos/0171/7344/logo.gif",
  });
  expect(description).not.toMatch(/<\w|&\w+;/);
});

test("a job open to the whole world", async () => {
  expect((await collected("Proxify AB"))?.location).toEqual({ kind: "worldwide" });
});

test("the list of countries is more precise than the region", async () => {
  const location = (await collected("Lemon.io"))?.location;

  if (location?.kind !== "countries") throw new Error("Countries are expected");
  expect(location.countries).toEqual(expect.arrayContaining(["AD", "GB", "US", "ZA"]));
  expect(location.countries).not.toContain("KG");
});

test("a region becomes the list of its countries", async () => {
  const location = (await collected("Tilt"))?.location;

  if (location?.kind !== "countries") throw new Error("Countries are expected");
  expect(location.countries).toEqual(expect.arrayContaining(["BR", "AR", "MX"]));
  expect(location.countries).not.toContain("US");
  expect(location.countries).not.toContain("CA");
});

test("an unfamiliar region is not guessed", async () => {
  const found = await collectWwr(async () => feed.replaceAll("Asia Only", "Middle Earth Only"));

  expect(found.find((job) => job.company === "Juniper Square")?.location).toEqual({
    kind: "unknown",
  });
});

test("only tech jobs are kept, each of them once even when several feeds have it", async () => {
  const found = await collectWwr(sameFeed);

  expect(found.map((job) => job.company).sort()).toEqual([
    "Juniper Square",
    "Lemon.io",
    "Proxify AB",
    "Tilt",
  ]);
});

test("a feed in an unfamiliar format is an error", async () => {
  await expect(collectWwr(async () => "<html><body>Sorry</body></html>")).rejects.toThrow();
});
