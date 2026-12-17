import { z } from "zod";
import { countryCode } from "@/jobs/countries";
import type { Job, JobLocation } from "@/jobs/job";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromSourceList } from "./level";
import { locationFromCountries, parseItems } from "./shared";
import type { FetchText } from "./source";

// Search by country also returns jobs open to the whole world.
const SEARCHES: { params: Record<string, string>; maxPages: number }[] = [
  { params: { q: "developer", country: "KG" }, maxPages: 50 },
  { params: { q: "engineer", country: "KG" }, maxPages: 50 },
  { params: { q: "developer" }, maxPages: 10 },
  { params: { q: "engineer" }, maxPages: 10 },
];

const TECH_CATEGORIES = ["Developer", "Data Science"];
const OTHER_CATEGORIES = ["Customer Service", "Sales"];
// Himalayas files some HR jobs under tech categories ("Head of People AI & Automation").
const PEOPLE_TITLE = /\b(?:people|hr|human resources|recruit\w*|talent)\b/i;

const pageSchema = z.object({ jobs: z.array(z.unknown()) });

export const jobSchema = z.object({
  guid: z.string(),
  applicationLink: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  companyName: z.string(),
  description: z.string(),
  locationRestrictions: z.array(z.string()),
  parentCategories: z.array(z.string()),
  seniority: z.array(z.string()),
  minSalary: z.number().nullable(),
  maxSalary: z.number().nullable(),
  currency: z.string().nullable(),
  salaryPeriod: z.string().nullable(),
  pubDate: z.number(),
  expiryDate: z.number(),
  companyLogo: z.unknown().optional(),
});

type HimalayasJob = z.infer<typeof jobSchema>;

export async function collectHimalayas(fetchText: FetchText): Promise<Job[]> {
  const found = new Map<string, Job>();
  for (const { params, maxPages } of SEARCHES) {
    for (let page = 1; page <= maxPages; page++) {
      const query = new URLSearchParams({
        ...params,
        sort: "recent",
        ai_training: "hide",
        page: String(page),
      });
      const body = await fetchText(`https://himalayas.app/jobs/api/search?${query}`);
      const items = pageSchema.parse(JSON.parse(body)).jobs;
      if (items.length === 0) break;

      for (const data of parseItems(items, jobSchema, "Himalayas")) {
        if (isTech(data)) found.set(data.guid, toJob(data));
      }
    }
  }
  return [...found.values()];
}

function isTech({ parentCategories, title }: HimalayasJob): boolean {
  if (parentCategories.some((category) => OTHER_CATEGORIES.includes(category))) return false;
  if (parentCategories.some((category) => TECH_CATEGORIES.includes(category))) {
    return isTechTitle(title) || !PEOPLE_TITLE.test(title);
  }
  return parentCategories.length === 0 && isTechTitle(title);
}

function toLocation(names: string[]): JobLocation {
  if (names.length === 0) return { kind: "worldwide" };
  const countries = names.map(countryCode).filter((code) => code !== undefined);
  return locationFromCountries(countries);
}

/** Some listings label an hourly rate as yearly pay. */
function periodOf(period: string, amount: number): string {
  return period === "annual" && amount < 1000 ? "hourly" : period;
}

export function toJob(job: HimalayasJob): Job {
  const hasSalary = job.minSalary !== null || job.maxSalary !== null;
  const logo =
    typeof job.companyLogo === "string" && job.companyLogo !== "" ? job.companyLogo : undefined;
  return {
    source: "himalayas",
    externalId: job.guid,
    url: job.applicationLink,
    title: job.title,
    company: job.companyName,
    description: htmlToText(job.description),
    location: toLocation(job.locationRestrictions),
    seniority: levelsFromSourceList(job.seniority),
    salary:
      hasSalary && job.currency && job.salaryPeriod
        ? {
            min: job.minSalary,
            max: job.maxSalary,
            currency: job.currency,
            period: periodOf(job.salaryPeriod, job.maxSalary ?? job.minSalary ?? 0),
          }
        : null,
    publishedAt: new Date(job.pubDate * 1000),
    expiresAt: new Date(job.expiryDate * 1000),
    ...(logo ? { logo } : {}),
  };
}
