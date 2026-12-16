import { expect, test } from "vitest";
import { type ArbeitnowJob, toJob as arbeitnowJob } from "@/sources/arbeitnow";
import { fromRemoteit, type Message } from "@/sources/telegram";
import { toJob as wwrJob } from "@/sources/wwr";

const wwrItem = (region: string, description: string) => ({
  guid: "https://weworkremotely.com/remote-jobs/x",
  link: "https://weworkremotely.com/remote-jobs/x",
  title: "Acme: Engineer",
  region,
  country: "",
  description,
  pubDate: new Date("2026-12-01T00:00:00Z"),
  expires_at: new Date("2027-01-01T00:00:00Z"),
});

test("WWR: a US headquarters line beats 'Anywhere in the World'", () => {
  const job = wwrJob(wwrItem("Anywhere in the World", "<p>Headquarters: Remote - US</p>"));
  expect(job.location).toEqual({ kind: "countries", countries: ["US"] });
});

test("WWR: a headquarters line without a restriction changes nothing", () => {
  expect(wwrJob(wwrItem("Anywhere in the World", "<p>Headquarters: Berlin</p>")).location).toEqual({
    kind: "worldwide",
  });
  expect(wwrJob(wwrItem("Anywhere in the World", "<p>Remote work</p>")).location).toEqual({
    kind: "worldwide",
  });
});

const arbeitnowItem = (location: string, description: string): ArbeitnowJob => ({
  slug: "x",
  url: "https://www.arbeitnow.com/jobs/x",
  company_name: "Acme",
  title: "Engineer",
  description,
  location,
  remote: true,
  created_at: 1_765_000_000,
});

test("Arbeitnow: 'choose where you live' makes a plain Remote job worldwide", () => {
  const job = arbeitnowJob(
    arbeitnowItem("Remote", "<p>Fully remote team - choose where you live</p>"),
  );
  expect(job.location).toEqual({ kind: "worldwide" });
});

test("Arbeitnow: a country in the location still wins over the text", () => {
  const job = arbeitnowJob(
    arbeitnowItem("Remote, Germany", "<p>Fully remote team - choose where you live</p>"),
  );
  expect(job.location).toEqual({ kind: "countries", countries: ["DE"] });
});

test("Arbeitnow: plain Remote without the phrase stays unknown", () => {
  expect(arbeitnowJob(arbeitnowItem("Remote", "<p>Great job</p>")).location).toEqual({
    kind: "unknown",
  });
});

const post = (text: string): Message => ({
  id: "Remoteit/1",
  date: "2026-12-01T00:00:00+00:00",
  text,
  applyUrl: null,
});

test("Telegram: 'REMOTE EU / GE' gives the EU countries and Georgia", () => {
  const job = fromRemoteit(post("ANDROID DEVELOPER (MIDDLE+) | REMOTE EU / GE | PERSONAL INVEST"));
  if (job?.location.kind !== "countries") throw new Error("Countries are expected");
  expect(job.location.countries).toEqual(expect.arrayContaining(["GE", "DE", "FR", "PL"]));
  expect(job.location.countries).not.toContain("GB");
});

test("Telegram: a single country code still gives that country", () => {
  const job = fromRemoteit(post("BACKEND DEVELOPER | REMOTE PL | ACME"));
  expect(job?.location).toEqual({ kind: "countries", countries: ["PL"] });
});
