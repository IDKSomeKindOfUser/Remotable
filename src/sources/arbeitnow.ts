import { convert } from "html-to-text";
import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

// The list API has no expiry; a collected vacancy is kept for a week.
const EXPIRES_IN_MS = 7 * 24 * 60 * 60 * 1000;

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
  const jobs: Job[] = [];
  for (let page = 1; page <= 3; page++) {
    const body = await fetchText(`https://www.arbeitnow.com/api/job-board-api?page=${page}`);
    const items = feedSchema.parse(JSON.parse(body)).data;
    const parsed = items
      .map((item) => jobSchema.safeParse(item))
      .filter((result) => result.success);
    if (items.length > 0 && parsed.length === 0) {
      throw new Error("Arbeitnow changed its job format");
    }
    for (const { data } of parsed) {
      if (data.remote !== true || !isTechTitle(data.title)) continue;
      jobs.push(toJob(data));
    }
    if (items.length < 300) break;
  }
  return jobs;
}

/** Arbeitnow sometimes escapes the whole HTML document, so decode it first. */
function decodeHtml(html: string): string {
  return convert(html, { wordwrap: false });
}

function toLocation(location: string, description: string): JobLocation {
  if (/worldwide|anywhere|global/i.test(location)) return { kind: "worldwide" };
  const countries = countriesIn(location);
  if (countries.length > 0) return { kind: "countries", countries };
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
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
  };
}
