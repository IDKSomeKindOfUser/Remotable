import { convert } from "html-to-text";
import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import { collectPages, expiresInWeek, locationFromCountries } from "./shared";
import type { FetchText } from "./source";

const feedSchema = z.object({ data: z.array(z.unknown()) });

export const jobSchema = z.object({
  slug: z.string(),
  url: z.url({ protocol: /^https?$/ }),
  company_name: z.string(),
  title: z.string(),
  description: z.string(),
  location: z.string(),
  remote: z.boolean(),
  created_at: z.number(),
});

export type ArbeitnowJob = z.infer<typeof jobSchema>;

export async function collectArbeitnow(fetchText: FetchText): Promise<Job[]> {
  return collectPages(fetchText, {
    name: "Arbeitnow",
    schema: jobSchema,
    urls: [1, 2, 3].map((page) => `https://www.arbeitnow.com/api/job-board-api?page=${page}`),
    page: (json) => {
      const items = feedSchema.parse(json).data;
      return { items, done: items.length < 300 };
    },
    keep: (data) => data.remote === true && isTechTitle(data.title),
    toJob,
  });
}

/** Arbeitnow sometimes escapes the whole HTML document, so decode it first. */
function decodeHtml(html: string): string {
  return convert(html, { wordwrap: false });
}

function toLocation(location: string, description: string): JobLocation {
  if (/worldwide|anywhere|global/i.test(location)) return { kind: "worldwide" };
  const countries = countriesIn(location);
  if (countries.length > 0) return locationFromCountries(countries);
  return /\bchoose where you (?:live|work)\b/i.test(description)
    ? { kind: "worldwide" }
    : { kind: "unknown" };
}

export function toJob(job: ArbeitnowJob): Job {
  const description = htmlToText(decodeHtml(job.description));
  return {
    source: "arbeitnow",
    externalId: job.slug,
    url: job.url,
    title: job.title,
    company: job.company_name,
    description,
    location: toLocation(job.location, description),
    seniority: levelsFromTitle(job.title),
    salary: salaryFromText(description),
    publishedAt: new Date(job.created_at * 1000),
    expiresAt: expiresInWeek(),
  };
}
