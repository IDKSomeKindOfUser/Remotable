import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

const feedSchema = z.array(z.unknown());

export const jobSchema = z.object({
  id: z.string(),
  url: z.url({ protocol: /^https?$/ }),
  position: z.string(),
  company: z.string(),
  description: z.string(),
  location: z.string(),
  salary_min: z.number(),
  salary_max: z.number(),
  epoch: z.number(),
  company_logo: z.unknown().optional(),
  logo: z.unknown().optional(),
});

type RemoteOkJob = z.infer<typeof jobSchema>;

export async function collectRemoteOk(fetchText: FetchText): Promise<Job[]> {
  const body = await fetchText("https://remoteok.com/api");
  const items = feedSchema.parse(JSON.parse(body));
  const jobs = items.map((item) => jobSchema.safeParse(item)).filter((result) => result.success);
  if (jobs.length === 0) throw new Error("Remote OK changed its job format");
  return jobs.map(({ data }) => toJob(data)).filter((job) => isTechTitle(job.title));
}

function toLocation(location: string): JobLocation {
  if (location === "Worldwide") return { kind: "worldwide" };
  const countries = countriesIn(location);
  return countries.length > 0 ? { kind: "countries", countries } : { kind: "unknown" };
}

function toSalary({ salary_min, salary_max }: RemoteOkJob): Job["salary"] {
  if (salary_min <= 0 && salary_max <= 0) return null;
  return {
    min: salary_min > 0 ? salary_min : null,
    max: salary_max > 0 ? salary_max : null,
    currency: "USD",
    period: "annual",
  };
}

function logoOf(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function toJob(job: RemoteOkJob): Job {
  const publishedAt = new Date(job.epoch * 1000);
  const description = htmlToText(job.description);
  const logo = logoOf(job.company_logo) ?? logoOf(job.logo);
  return {
    source: "remoteok",
    externalId: job.id,
    url: job.url,
    title: job.position,
    company: job.company,
    description,
    location: toLocation(job.location),
    seniority: levelsFromTitle(job.position),
    salary: toSalary(job) ?? salaryFromText(description),
    publishedAt,
    // Remote OK gives no expiry date; assume jobs stay up for 60 days.
    expiresAt: new Date(publishedAt.getTime() + 60 * 24 * 60 * 60 * 1000),
    ...(logo ? { logo } : {}),
  };
}
