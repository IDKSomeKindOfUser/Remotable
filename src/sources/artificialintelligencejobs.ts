import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { isTechTitle } from "@/jobs/tech-title";
import { levelsFromTitleOrSource } from "./level";
import { collectPages, expiresInWeek, locationFromCountries } from "./shared";
import type { FetchText } from "./source";

const feedSchema = z.object({ jobs: z.array(z.unknown()) });

export const jobSchema = z.object({
  title: z.string(),
  company: z.string(),
  location: z.string().nullable().optional(),
  region: z.string().nullable().optional(),
  remote: z.boolean(),
  salary: z.string().nullable().optional(),
  posted: z.coerce.date(),
  url: z.url({ protocol: /^https?$/ }),
  level: z.string().nullable().optional(),
});

type ArtificialIntelligenceJobsJob = z.infer<typeof jobSchema>;

export async function collectArtificialIntelligenceJobs(fetchText: FetchText): Promise<Job[]> {
  return collectPages(fetchText, {
    name: "Artificial Intelligence Jobs",
    schema: jobSchema,
    urls: [0, 200, 400].map(
      (offset) =>
        `https://artificialintelligencejobs.co/api/jobs?remote=true&category=Engineering&limit=200&offset=${offset}`,
    ),
    page: (json) => {
      const items = feedSchema.parse(json).jobs;
      return { items, done: items.length < 200 };
    },
    keep: (data) => data.remote === true && isTechTitle(data.title),
    toJob,
  });
}

function toLocation(
  location: string | null | undefined,
  region: string | null | undefined,
): JobLocation {
  const text = [location, region]
    .filter((part): part is string => part !== null && part !== undefined && part.trim() !== "")
    .join("; ");
  if (/worldwide|anywhere|global/i.test(text)) return { kind: "worldwide" };
  const countries = countriesIn(text);
  return locationFromCountries(countries);
}

const SALARY_CURRENCY = /CA\$|US\$|[$€£]/;
/** "10%" and "10-15%" are bonus or equity shares, not pay. */
const PERCENTAGE = /(?:\d+(?:\.\d+)?\s*[-–—]\s*)?\d+(?:\.\d+)?\s*%/g;
const SALARY_AMOUNT = /(\d[\d,]*(?:\.\d+)?)\s*([KkMm])?/g;

function currencyOf(text: string): string | null {
  const [sign] = text.match(SALARY_CURRENCY) ?? [];
  if (sign === "CA$") return "CAD";
  if (sign === "US$" || sign === "$") return "USD";
  if (sign === "€") return "EUR";
  if (sign === "£") return "GBP";
  return null;
}

/** Reads "$347K – $445K • Offers Equity" and similar strings as a yearly range. */
function toSalary(text: string | null): Job["salary"] {
  if (text === null) return null;
  const currency = currencyOf(text);
  if (currency === null) return null;

  const amounts: number[] = [];
  for (const match of text.replace(PERCENTAGE, "").matchAll(SALARY_AMOUNT)) {
    const value = Number(match[1]?.replace(/,/g, ""));
    if (!Number.isFinite(value) || value <= 0) continue;
    const suffix = match[2]?.toLowerCase();
    const scale = suffix === "k" ? 1_000 : suffix === "m" ? 1_000_000 : 1;
    amounts.push(Math.round(value * scale));
  }
  if (amounts.length === 0) return null;

  return {
    min: amounts[0] ?? null,
    max: amounts[1] ?? null,
    currency,
    period: "annual",
  };
}

export function toJob(job: ArtificialIntelligenceJobsJob): Job {
  const segments = new URL(job.url).pathname.split("/").filter(Boolean);
  return {
    source: "aijobs",
    externalId: segments.at(-1) ?? job.url,
    url: job.url,
    title: job.title,
    company: job.company,
    description: "",
    location: toLocation(job.location, job.region),
    seniority: levelsFromTitleOrSource(job.title, job.level),
    salary: toSalary(job.salary ?? null),
    publishedAt: job.posted,
    expiresAt: expiresInWeek(),
  };
}
