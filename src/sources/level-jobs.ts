import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { isTechTitle } from "@/jobs/tech-title";
import { levelsFromTitleOrSource } from "./level";
import { expiresInWeek, parseItems, positive } from "./shared";
import type { FetchText } from "./source";

const listSchema = z.object({ items: z.array(z.unknown()) });

const listItemSchema = z.object({
  id: z.string(),
  title: z.string(),
  remote: z.boolean(),
});

export const detailSchema = z.object({
  id: z.string(),
  url: z.url({ protocol: /^https?$/ }),
  company: z.string(),
  title: z.string(),
  description_text: z.string(),
  posted_at: z.coerce.date(),
  expires_at: z.coerce.date().nullable().optional(),
  remote: z.boolean(),
  location: z.string().nullable().optional(),
  country: z.string().nullable().optional(),
  salary_min: z.number().nullable().optional(),
  salary_max: z.number().nullable().optional(),
  salary_currency: z.string().nullable().optional(),
  seniority: z.string().nullable().optional(),
});

type LevelJob = z.infer<typeof detailSchema>;

export async function collectLevelJobs(fetchText: FetchText): Promise<Job[]> {
  const jobs: Job[] = [];
  let completed = 0;
  let firstError: unknown;
  for (let page = 1; page <= 3; page++) {
    const body = await fetchText(
      `https://jobsbylevel.com/api/v1/jobs?remote=true&ai_level_min=3&posted_within_hours=168&per_page=20&page=${page}`,
    );
    const items = listSchema.parse(JSON.parse(body)).items;
    for (const data of parseItems(items, listItemSchema, "Level")) {
      if (data.remote !== true || !isTechTitle(data.title)) continue;
      try {
        const detailBody = await fetchText(`https://jobsbylevel.com/api/v1/jobs/${data.id}`);
        let detailJson: unknown;
        try {
          detailJson = JSON.parse(detailBody);
        } catch {
          throw new Error("Level changed its job format");
        }
        const detail = detailSchema.safeParse(detailJson);
        if (!detail.success) throw new Error("Level changed its job format");
        completed += 1;
        if (detail.data.remote !== true) continue;
        jobs.push(toJob(detail.data));
      } catch (error) {
        if (firstError === undefined) firstError = error;
      }
    }
    if (items.length < 20) break;
  }
  if (completed === 0 && firstError !== undefined) throw firstError;
  return jobs;
}

function toLocation(
  location: string | null | undefined,
  country: string | null | undefined,
): JobLocation {
  const text = location ?? "";
  if (/worldwide|anywhere|global/i.test(text)) return { kind: "worldwide" };
  const countries = countriesIn(text);
  if (countries.length > 0) return { kind: "countries", countries };
  if (/^remote$/i.test(text.trim())) return { kind: "unknown" };
  if (country !== null && country !== undefined && /^[A-Za-z]{2}$/.test(country)) {
    return { kind: "countries", countries: [country.toUpperCase()] };
  }
  return { kind: "unknown" };
}

function toSalary(job: LevelJob): Job["salary"] {
  const min = positive(job.salary_min);
  const max = positive(job.salary_max);
  const currency = job.salary_currency?.trim() ?? "";
  if ((min === null && max === null) || currency === "") return null;
  return { min, max, currency, period: "annual" };
}

export function toJob(job: LevelJob): Job {
  return {
    source: "level",
    externalId: job.id,
    url: job.url,
    title: job.title,
    company: job.company,
    description: job.description_text,
    location: toLocation(job.location, job.country),
    seniority: levelsFromTitleOrSource(job.title, job.seniority),
    salary: toSalary(job),
    publishedAt: job.posted_at,
    expiresAt: job.expires_at ?? expiresInWeek(),
  };
}
