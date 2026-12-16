import { expect, test } from "vitest";
import { collectAll } from "@/collect";
import { openDatabase } from "@/db/client";
import type { Job } from "@/jobs/job";
import { listJobs } from "@/jobs/store";
import { toJob as aiJobsToJob } from "@/sources/artificialintelligencejobs";
import { toJob as himalayasToJob } from "@/sources/himalayas";
import { collectTelegram, fromRemoteit, fromRemotejobss } from "@/sources/telegram";

const undated = { id: "Remoteit/1", date: "", applyUrl: null };

test("a Telegram post without a date is skipped", () => {
  expect(fromRemoteit({ ...undated, text: "Backend Developer | Global | Acme" })).toBeNull();
  expect(
    fromRemotejobss({ ...undated, text: "🚀 Backend Developer\n🏢 Company: Acme\n" }),
  ).toBeNull();
});

test("Telegram pages where no post has a date are reported as a changed format", async () => {
  const page =
    '<div data-post="Remoteit/1"><div class="tgme_widget_message_text js" dir="auto">Backend Developer | Global | Acme</div></div>';

  await expect(collectTelegram(async () => page)).rejects.toThrow("Telegram changed");
});

const aiSalary = (salary: string) =>
  aiJobsToJob({
    title: "Backend Developer",
    company: "Acme",
    remote: true,
    salary,
    posted: new Date("2026-12-10T00:00:00Z"),
    url: "https://artificialintelligencejobs.co/jobs/one",
  }).salary;

const usd = (min: number, max: number | null) => ({
  min,
  max,
  currency: "USD",
  period: "annual",
});

test("a percentage in an aijobs salary is not an amount", () => {
  expect(aiSalary("$180K • +10% bonus")).toEqual(usd(180_000, null));
  expect(aiSalary("10% bonus • $150K")).toEqual(usd(150_000, null));
  expect(aiSalary("$150K – $180K • 10-15% bonus")).toEqual(usd(150_000, 180_000));
  expect(aiSalary("$150K – $180K • 7.5% equity")).toEqual(usd(150_000, 180_000));
  expect(aiSalary("$ competitive + 10% bonus")).toBeNull();
});

const himalayasSalary = (minSalary: number | null, maxSalary: number | null) =>
  himalayasToJob({
    guid: "one",
    applicationLink: "https://himalayas.app/one",
    title: "Backend Developer",
    companyName: "Acme",
    description: "",
    locationRestrictions: [],
    parentCategories: ["Developer"],
    seniority: [],
    minSalary,
    maxSalary,
    currency: "USD",
    salaryPeriod: "annual",
    pubDate: 1_796_000_000,
    expiryDate: 1_800_000_000,
  }).salary;

test("a Himalayas yearly salary below 1000 is an hourly rate", () => {
  expect(himalayasSalary(45, 60)?.period).toBe("hourly");
  expect(himalayasSalary(null, 80)?.period).toBe("hourly");
  expect(himalayasSalary(90, null)?.period).toBe("hourly");
});

test("a Himalayas yearly salary from 1000 stays yearly", () => {
  expect(himalayasSalary(1000, 1500)?.period).toBe("annual");
  expect(himalayasSalary(115_200, null)?.period).toBe("annual");
});

const job: Job = {
  source: "himalayas",
  externalId: "one",
  url: "https://example.com/one",
  title: "Backend Developer",
  company: "Acme",
  description: "React",
  location: { kind: "worldwide" },
  seniority: [],
  salary: null,
  publishedAt: new Date("2026-12-01T00:00:00Z"),
  expiresAt: new Date("2027-01-01T00:00:00Z"),
};

test("open applications that are not vacancies are not saved", async () => {
  const titles = [
    "General Job Inquiry",
    "General Application - Software Engineer",
    "Always Hiring: Senior Developers",
    "Open Application (Engineering)",
    "Speculative Application - Developer",
    "Join our Talent Pool - Engineers",
    "Software Engineer, General Purpose Robotics",
    "Application Developer",
  ];
  const found = titles.map((title, index) => ({
    ...job,
    title,
    externalId: String(index),
    url: `https://example.com/${index}`,
    company: `Company ${index}`,
  }));
  const db = await openDatabase();

  const report = await collectAll(
    db,
    { himalayas: async () => found },
    async () => "",
    new Date("2026-12-10T00:00:00Z"),
  );

  expect((await listJobs(db)).map((saved) => saved.title).sort()).toEqual([
    "Application Developer",
    "Software Engineer, General Purpose Robotics",
  ]);
  expect(report).toEqual([{ source: "himalayas", found: 2 }]);
});
