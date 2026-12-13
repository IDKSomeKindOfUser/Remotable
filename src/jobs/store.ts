import { and, desc, eq, getTableColumns, lte, ne, sql } from "drizzle-orm";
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

async function isInAnotherSource(db: Database, job: Job): Promise<boolean> {
  const [copy] = await db
    .select({ id: jobs.id })
    .from(jobs)
    .where(
      and(
        ne(jobs.source, job.source),
        eq(sql`lower(${jobs.company})`, job.company.toLowerCase()),
        eq(sql`lower(${jobs.title})`, job.title.toLowerCase()),
      ),
    )
    .limit(1);
  return copy !== undefined;
}

export async function saveJobs(db: Database, found: Job[]): Promise<void> {
  for (const job of found) {
    if (await isInAnotherSource(db, job)) continue;
    const row = toRow(job);
    await db
      .insert(jobs)
      .values(row)
      .onConflictDoUpdate({ target: [jobs.source, jobs.externalId], set: row });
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
