import { desc, getTableColumns, lte, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobs } from "@/db/schema";
import { type Job, workFormatOf } from "./job";

type JobRow = typeof jobs.$inferSelect;

function toRow(job: Job): typeof jobs.$inferInsert {
  const { location, salary, logo, workFormat, city, ...fields } = job;
  return {
    ...fields,
    logoUrl: logo || null,
    workFormat: workFormatOf({ workFormat }),
    city: city?.trim() ? city : null,
    locationKind: location.kind,
    countries: location.kind === "countries" ? location.countries : [],
    salaryMin: salary?.min ?? null,
    salaryMax: salary?.max ?? null,
    salaryCurrency: salary?.currency ?? null,
    salaryPeriod: salary?.period ?? null,
  };
}

export function toJob(row: JobRow): Job {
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
    ...(row.logoUrl ? { logo: row.logoUrl } : {}),
    ...(row.workFormat !== "remote" ? { workFormat: row.workFormat } : {}),
    ...(row.city?.trim() ? { city: row.city } : {}),
  };
}

/** Rows per insert: few queries to a far server, and well under the parameter limit. */
const CHUNK = 200;

/** Company and title, case ignored: the same vacancy posted in several sources. */
function vacancyKey(company: string, title: string): string {
  return `${company.toLowerCase()}\n${title.toLowerCase()}`;
}

/**
 * Saves jobs in a few queries. A vacancy already held by another source is skipped,
 * and so is a later copy from another source in the same call. A repeated id keeps the later copy.
 */
export async function saveJobs(db: Database, found: Job[]): Promise<void> {
  const held = await db
    .selectDistinct({ source: jobs.source, company: jobs.company, title: jobs.title })
    .from(jobs);
  const sourcesByVacancy = new Map<string, Set<Job["source"]>>();
  for (const row of held) {
    const key = vacancyKey(row.company, row.title);
    const sources = sourcesByVacancy.get(key) ?? new Set();
    sources.add(row.source);
    sourcesByVacancy.set(key, sources);
  }

  const kept = new Map<string, Job>();
  for (const job of found) {
    const key = vacancyKey(job.company, job.title);
    const sources = sourcesByVacancy.get(key) ?? new Set();
    if ([...sources].some((source) => source !== job.source)) continue;
    sources.add(job.source);
    sourcesByVacancy.set(key, sources);
    kept.set(`${job.source}\n${job.externalId}`, job);
  }

  const { id: _, ...columns } = getTableColumns(jobs);
  const fromInsert = Object.fromEntries(
    Object.entries(columns).map(([key, column]) => [key, sql.raw(`excluded."${column.name}"`)]),
  );
  const onConflict = {
    ...fromInsert,
    description: sql`case when excluded."description" = '' then "jobs"."description" else excluded."description" end`,
  };
  const rows = [...kept.values()].map(toRow);
  for (let i = 0; i < rows.length; i += CHUNK) {
    await db
      .insert(jobs)
      .values(rows.slice(i, i + CHUNK))
      .onConflictDoUpdate({ target: [jobs.source, jobs.externalId], set: onConflict });
  }
}

export async function listJobs(db: Database): Promise<Job[]> {
  const rows = await db.select().from(jobs).orderBy(desc(jobs.publishedAt));
  return rows.map(toJob);
}

/** Jobs for the feed. Descriptions are left in the database: they are most of the bytes and the feed never shows them. */
export async function listJobsWithoutDescription(
  db: Database,
): Promise<Omit<Job, "description">[]> {
  const { description: _, ...columns } = getTableColumns(jobs);
  const rows = await db.select(columns).from(jobs).orderBy(desc(jobs.publishedAt));
  return rows.map((row) => {
    const { description: _, ...job } = toJob({ ...row, description: "" });
    return job;
  });
}

export async function deleteExpiredJobs(db: Database, now: Date): Promise<void> {
  await db.delete(jobs).where(lte(jobs.expiresAt, now));
}
