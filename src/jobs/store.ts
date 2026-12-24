import { desc, getTableColumns, lte, sql } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobs } from "@/db/schema";
import { detectJobLanguage, type Job, type JobLanguage, jobLanguageOf, workFormatOf } from "./job";

type JobRow = typeof jobs.$inferSelect;

function toRow(job: Job): typeof jobs.$inferInsert {
  const { location, salary, logo, workFormat, city, language: _language, ...fields } = job;
  return {
    ...fields,
    language: jobLanguageOf(job),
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
  const { source, externalId, url, title, company, description, seniority, language } = row;
  return {
    source,
    externalId,
    url,
    title,
    company,
    description,
    language,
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

function idKeyOf(source: string, externalId: string): string {
  return `${source}\n${externalId}`;
}

const TRACKING_PARAMS = new Set([
  "_ga",
  "_gl",
  "dclid",
  "fbclid",
  "gclid",
  "igshid",
  "li_fat_id",
  "mc_cid",
  "mc_eid",
  "msclkid",
  "srsltid",
  "ttclid",
  "twclid",
  "yclid",
]);

function isTrackingParam(name: string): boolean {
  const key = name.toLowerCase();
  return key.startsWith("utm_") || TRACKING_PARAMS.has(key);
}

/** Drops only tracking parameters; functional query selectors and meaningful fragments stay. */
function canonicalJobUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return raw.trim();
  }
  const params = [...url.searchParams.entries()]
    .filter(([name]) => !isTrackingParam(name))
    .sort(([nameA, valueA], [nameB, valueB]) => {
      if (nameA !== nameB) return nameA < nameB ? -1 : 1;
      return valueA < valueB ? -1 : valueA > valueB ? 1 : 0;
    });
  url.search = "";
  for (const [name, value] of params) url.searchParams.append(name, value);
  return url.href;
}

/** Keep the first source for a vacancy and collapse translations with a shared posting URL. */
export async function saveJobs(db: Database, found: Job[]): Promise<void> {
  const held = await db
    .select({
      source: jobs.source,
      externalId: jobs.externalId,
      company: jobs.company,
      title: jobs.title,
      url: jobs.url,
      language: jobs.language,
      hasDescription: sql<boolean>`${jobs.description} <> ''`,
    })
    .from(jobs);
  const heldById = new Map(held.map((row) => [idKeyOf(row.source, row.externalId), row]));
  const sourcesByVacancy = new Map<string, Set<Job["source"]>>();
  const languagesByUrl = new Map<string, Map<string, string>>();
  const languageKey = (title: string, language: JobLanguage) =>
    `${language}/${detectJobLanguage(title, "")}`;
  function remember(
    job: Pick<Job, "source" | "externalId" | "company" | "title" | "url">,
    language: JobLanguage,
  ) {
    const key = vacancyKey(job.company, job.title);
    const sources = sourcesByVacancy.get(key) ?? new Set();
    sources.add(job.source);
    sourcesByVacancy.set(key, sources);
    const url = canonicalJobUrl(job.url);
    const owners = languagesByUrl.get(url) ?? new Map();
    owners.set(idKeyOf(job.source, job.externalId), languageKey(job.title, language));
    languagesByUrl.set(url, owners);
  }
  for (const row of held) remember(row, row.language);

  const kept = new Map<string, Job>();
  for (const job of found) {
    const key = vacancyKey(job.company, job.title);
    const sources = sourcesByVacancy.get(key);
    if (sources && [...sources].some((source) => source !== job.source)) continue;

    const id = idKeyOf(job.source, job.externalId);
    const previous = heldById.get(id);
    const language =
      job.language ??
      (job.description === "" && previous?.hasDescription ? previous.language : jobLanguageOf(job));
    const owners = languagesByUrl.get(canonicalJobUrl(job.url));
    if (
      !previous &&
      owners &&
      !owners.has(id) &&
      [...owners.values()].some((lang) => lang !== languageKey(job.title, language))
    )
      continue;
    const replaced = kept.get(id) ?? previous;
    if (replaced && canonicalJobUrl(replaced.url) !== canonicalJobUrl(job.url)) {
      languagesByUrl.get(canonicalJobUrl(replaced.url))?.delete(id);
    }

    remember(job, language);
    kept.set(id, { ...job, language });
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
  return rows.map((row) => {
    const job = toJob(row);
    if (job.language === "en" && detectJobLanguage(job.title, job.description) === "en") {
      const { language: _, ...legacy } = job;
      return legacy;
    }
    return job;
  });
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
