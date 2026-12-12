import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectRemoteOk } from "@/sources/remoteok";

const feed = readFileSync(new URL("fixtures/remoteok.json", import.meta.url), "utf8");
const sameFeed = async () => feed;

const collected = async (company: string, body = feed) =>
  (await collectRemoteOk(async () => body)).find((job) => job.company === company);

test("a job is converted to the common format", async () => {
  const { description, ...job } = (await collected("Climavision")) ?? { description: "" };

  expect(job).toEqual({
    source: "remoteok",
    externalId: "1138880",
    url: "https://remoteOK.com/remote-jobs/remote-senior-software-engineer-backend-c-net-climavision-1138880",
    title: "Senior Software Engineer (Backend, C#/.NET)",
    company: "Climavision",
    location: { kind: "countries", countries: ["US"] },
    seniority: ["Senior"],
    salary: { min: 115000, max: 160000, currency: "USD", period: "annual" },
    publishedAt: new Date("2026-12-11T18:40:08Z"),
    expiresAt: new Date("2027-02-09T18:40:08Z"),
  });
  expect(description).toMatch(/Climavision/);
  expect(description).not.toMatch(/<\w|&\w+;/);
});

test("a job without pay has no salary", async () => {
  expect((await collected("Intermedia"))?.salary).toBeNull();
});

test("a region becomes the list of its countries", async () => {
  const location = (await collected("Intermedia"))?.location;

  if (location?.kind !== "countries") throw new Error("Countries are expected");
  expect(location.countries).toEqual(expect.arrayContaining(["DE", "FR", "GB"]));
  expect(location.countries).not.toContain("US");
});

test("worldwide jobs are open to the whole world", async () => {
  const body = feed.replaceAll('"location":"Europe"', '"location":"Worldwide"');

  expect((await collected("Intermedia", body))?.location).toEqual({ kind: "worldwide" });
});

test("a city is not turned into a country", async () => {
  expect((await collected("CertifyOS"))?.location).toEqual({ kind: "unknown" });
});

test("only tech jobs are kept", async () => {
  const found = await collectRemoteOk(sameFeed);

  expect(found.map((job) => job.company).sort()).toEqual([
    "CertifyOS",
    "Climavision",
    "Intermedia",
  ]);
});

test("the notice with the terms of use is not a job", async () => {
  const found = await collectRemoteOk(sameFeed);

  expect(found.every((job) => job.externalId !== "")).toBe(true);
  expect(found).toHaveLength(3);
});

test("a feed in an unfamiliar format is an error", async () => {
  await expect(collectRemoteOk(async () => "<html><body>Sorry</body></html>")).rejects.toThrow();
  await expect(collectRemoteOk(async () => JSON.stringify([{}, { foo: 1 }]))).rejects.toThrow(
    "Remote OK changed its job format",
  );
});
