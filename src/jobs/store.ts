import { desc } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobs } from "@/db/schema";
import type { Job } from "./job";

type JobRow = typeof jobs.$inferSelect;

function toRow(job: Job): typeof jobs.$inferInsert {
  const { location, salary, ...fields } = job;
  return {
    ...fields,
    locationKind: location.kind,
    countries: location.kind === "countries" ? location.countries : [],
    salaryMin: salary?.min ?? null,
    salaryMax: salary?.max ?? null,
    salaryCurrency: salary?.currency ?? null,
    salaryPeriod: salary?.period ?? null,
  };
}

function toJob(row: JobRow): Job {
  const { source, externalId, url, title, company, description, seniority } = row;
  return {
    source,
    externalId,
    url,
    title,
    company,
    description,
    location:
      row.locationKind === "countries"
        ? { kind: "countries", countries: row.countries }
        : { kind: row.locationKind },
    seniority,
    salary:
      row.salaryCurrency && row.salaryPeriod
        ? {
            min: row.salaryMin,
            max: row.salaryMax,
            currency: row.salaryCurrency,
            period: row.salaryPeriod,
          }
        : null,
    publishedAt: row.publishedAt,
    expiresAt: row.expiresAt,
  };
}

export async function saveJobs(db: Database, found: Job[]): Promise<void> {
  for (const job of found) {
    await db.insert(jobs).values(toRow(job));
  }
}

export async function listJobs(db: Database): Promise<Job[]> {
  const rows = await db.select().from(jobs).orderBy(desc(jobs.publishedAt));
  return rows.map(toJob);
}
