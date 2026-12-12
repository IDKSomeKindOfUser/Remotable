import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { collectHn } from "@/sources/hn";

const read = (name: string) => readFileSync(new URL(`fixtures/${name}`, import.meta.url), "utf8");
const search = read("hn-search.json");
const thread = read("hn-thread.json");

const site = async (url: string) => {
  if (url.includes("/search_by_date?")) return search;
  if (url.endsWith("/items/50716606")) return thread;
  throw new Error(`Unexpected request: ${url}`);
};

/** A thread where the only comment starts with this line. */
const withHeader = (text: string) => async (url: string) =>
  url.includes("/search_by_date?")
    ? search
    : JSON.stringify({ children: [{ id: 1, created_at: "2026-12-01T16:00:00.000Z", text }] });

const locationOf = async (header: string) => (await collectHn(withHeader(header)))[0]?.location;

test("a comment in the newest hiring thread is converted to the common format", async () => {
  const found = await collectHn(site);

  expect(found.find((job) => job.company === "Grafana Labs")).toEqual({
    source: "hn",
    externalId: "50726835",
    url: "https://news.ycombinator.com/item?id=50726835",
    title: "Senior Fullstack Engineer",
    company: "Grafana Labs",
    description: expect.stringContaining("Join our Catalog team"),
    location: { kind: "countries", countries: ["CA", "US"] },
    seniority: ["Senior"],
    salary: null,
    publishedAt: new Date("2026-12-02T09:02:48Z"),
    expiresAt: new Date("2027-01-16T09:02:48Z"),
  });
});

test("only remote tech jobs are kept, replies and deleted comments are skipped", async () => {
  const found = await collectHn(site);

  expect(found.map((job) => job.company).sort()).toEqual([
    "Common Prefix",
    "Enveritas (YC S18, non-profit)",
    "Grafana Labs",
    "Mary & Pip",
    "Perry Street Software",
    "Proofline",
    "StaysUp",
  ]);
});

test.each([
  ["REMOTE worldwide"],
  ["Remote (Global)"],
  ["REMOTE (Worldwide: US / Canada / Europe)"],
  ["Remote, anywhere"],
])("%s is open to the whole world", async (remote) => {
  expect(await locationOf(`Acme | Developer | ${remote}`)).toEqual({ kind: "worldwide" });
});

test.each([
  ["REMOTE US", ["US"]],
  ["Remote (US-only)", ["US"]],
  ["REMOTE (U.S.)", ["US"]],
  ["Remote anywhere in the United States", ["US"]],
  ["REMOTE (London or anywhere in the UK)", ["GB"]],
  ["REMOTE (Canada, Australia, New Zealand)", ["AU", "CA", "NZ"]],
  ["Vancouver, Canada or REMOTE (Germany)", ["DE"]],
])("%s is open to the named countries", async (remote, countries) => {
  expect(await locationOf(`Acme | Developer | ${remote}`)).toEqual({
    kind: "countries",
    countries,
  });
});

test("a region is open to its countries", async () => {
  const location = await locationOf("Acme | Developer | REMOTE (EU)");

  if (location?.kind !== "countries") throw new Error("Countries are expected");
  expect(location.countries).toHaveLength(27);
  expect(location.countries).not.toContain("GB");
});

test.each([
  ["REMOTE"],
  ["REMOTE (2h CET overlap)"],
  ["REMOTE (US time zones)"],
  ["REMOTE (US preferred)"],
  ["Athens, Greece / REMOTE"],
  ["REMOTE (New Mexico)"],
])("%s does not say clearly who can apply", async (remote) => {
  expect(await locationOf(`Acme | Developer | ${remote}`)).toEqual({ kind: "unknown" });
});

test.each([
  ["ONSITE"],
  ["NOT REMOTE"],
  ["No remote"],
  ["ONSITE + PART REMOTE"],
])("%s is not a remote job", async (place) => {
  expect(await collectHn(withHeader(`Acme | Developer | ${place}`))).toEqual([]);
});

test("someone looking for work is not a job", async () => {
  const header = "SEEKING WORK | Python Developer | Remote";

  expect(await collectHn(withHeader(header))).toEqual([]);
});

test("a link after the company name is dropped", async () => {
  const found = await collectHn(withHeader("Acme (https://acme.com) | Developer | REMOTE"));

  expect(found[0]?.company).toBe("Acme");
});

test("a missing hiring thread is an error", async () => {
  await expect(collectHn(async () => '{"hits":[]}')).rejects.toThrow();
});
