import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { isTechTitle } from "@/jobs/tech-title";
import { levelsFromTitleOrSource } from "./level";
import type { FetchText } from "./source";

const feedSchema = z.object({
  jobs: z.array(z.unknown()),
  has_next: z.boolean().optional(),
});

export const jobSchema = z.object({
  id: z.string(),
  url: z.url({ protocol: /^https?$/ }),
  company_name: z.string(),
  title: z.string(),
  description: z.string(),
  location: z.string().nullable().optional(),
  workplace: z.string(),
  remote_scope: z.string().nullable().optional(),
  salary_min: z.number().nullable().optional(),
  salary_max: z.number().nullable().optional(),
  experience_level: z.string().nullable().optional(),
  published_at: z.coerce.date(),
  expires_at: z.coerce.date(),
  company_logo_url: z.unknown().optional(),
});

type AiDevJobsJob = z.infer<typeof jobSchema>;

export async function collectAiDevJobs(fetchText: FetchText): Promise<Job[]> {
  const jobs: Job[] = [];
  for (let page = 1; page <= 5; page++) {
    const body = await fetchText(
      `https://aidevboard.com/api/v1/jobs?workplace=remote&limit=50&page=${page}`,
    );
    const feed = feedSchema.parse(JSON.parse(body));
    const parsed = feed.jobs
      .map((item) => jobSchema.safeParse(item))
      .filter((result) => result.success);
    if (feed.jobs.length > 0 && parsed.length === 0) {
      throw new Error("AI Dev Jobs changed its job format");
    }
    for (const { data } of parsed) {
      if (data.workplace !== "remote" || !isTechTitle(data.title)) continue;
      jobs.push(toJob(data));
    }
    if (feed.has_next === false || feed.jobs.length < 50) break;
  }
  return jobs;
}

function toLocation(job: AiDevJobsJob): JobLocation {
  if (job.remote_scope === "global") return { kind: "worldwide" };
  const countries = countriesIn(job.location ?? "");
  return countries.length > 0 ? { kind: "countries", countries } : { kind: "unknown" };
}

function positive(value: number | null | undefined): number | null {
  return value !== null && value !== undefined && value > 0 ? value : null;
}

function toSalary(job: AiDevJobsJob): Job["salary"] {
  const min = positive(job.salary_min);
  const max = positive(job.salary_max);
  if (min === null && max === null) return null;
  return { min, max, currency: "USD", period: "annual" };
}

export function toJob(job: AiDevJobsJob): Job {
  const logo =
    typeof job.company_logo_url === "string" && job.company_logo_url !== ""
      ? job.company_logo_url
      : undefined;
  return {
    source: "aidevjobs",
    externalId: job.id,
    url: job.url,
    title: job.title,
    company: job.company_name,
    description: job.description,
    location: toLocation(job),
    seniority: levelsFromTitleOrSource(job.title, job.experience_level),
    salary: toSalary(job),
    publishedAt: job.published_at,
    expiresAt: job.expires_at,
    ...(logo ? { logo } : {}),
  };
}
