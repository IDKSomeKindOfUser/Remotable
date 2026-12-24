import { and, desc, eq, getTableColumns } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobs as jobsTable, logoColors } from "@/db/schema";
import type { FoundSkill } from "@/skills/extract";
import { listJobSkills } from "@/skills/store";
import { type Job, type JobLanguage, jobLanguageOf, type WorkFormat, workFormatOf } from "./job";
import { toJob } from "./store";
import { judgeJob, type Verdict, type VerdictResult } from "./verdict";

/** A feed job. The description is optional: loadFeedJobs leaves it in the database. */
export type FeedJob = Omit<Job, "description"> & {
  description?: string;
  brandColor?: string;
  skills: FoundSkill[];
};

export type FeedFilters = {
  query: string;
  country: string;
  verdicts: Verdict[];
  seniority: string[];
  sort: "new" | "fit" | "salary";
  minSalary?: number | null;
  /** Absent or empty means every format. */
  formats?: WorkFormat[];
  /** Absent means every language. */
  language?: JobLanguage;
};

export type FeedItem = { job: FeedJob; result: VerdictResult };

/** A missing skill and the number of jobs that ask for it. */
export type MissingSkill = { name: string; count: number };

export type Feed = {
  items: FeedItem[];
  total: number;
  verdictCounts: Record<Verdict, number>;
  seniorities: string[];
  topMissing: MissingSkill[];
};

const VERDICT_ORDER: Record<Verdict, number> = { fit: 0, maybe: 1, no: 2 };

const TOP_MISSING_LIMIT = 8;

/** Lowercase, without accents, ready for plain substring matching. */
function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function searchWords(query: string): string[] {
  return fold(query)
    .split(/\s+/)
    .filter((word) => word !== "");
}

function matchesSearch(job: FeedJob, words: string[]): boolean {
  if (words.length === 0) return true;
  const haystack = fold(`${job.title} ${job.company}`);
  return words.every((word) => haystack.includes(word));
}

function matchesSeniority(job: FeedJob, levels: Set<string>): boolean {
  if (levels.size === 0) return true;
  return job.seniority.some((level) => levels.has(level));
}

/**
 * Remote jobs are always visible. Office and hybrid jobs need the selected country
 * in their country list. A job with an unknown format is hidden only when its list
 * excludes the selected country.
 */
function visibleInCountry(job: FeedJob, country: string): boolean {
  const format = workFormatOf(job);
  if (format === "remote") return true;
  const listed = job.location.kind === "countries" && job.location.countries.includes(country);
  if (format === "unknown") return listed || job.location.kind !== "countries";
  return listed;
}

function matchesFormat(job: FeedJob, formats: Set<WorkFormat>): boolean {
  if (formats.size === 0) return true;
  const format = workFormatOf(job);
  return format !== "unknown" && formats.has(format);
}

function matchesLanguage(job: FeedJob, language: JobLanguage | null): boolean {
  if (language === null) return true;
  return jobLanguageOf({ ...job, description: job.description ?? "" }) === language;
}

/** The top of the pay range, or the single amount when only one side is known. */
function salaryTop(job: FeedJob): number | null {
  if (job.salary === null) return null;
  return job.salary.max ?? job.salary.min;
}

function matchesSalary(job: FeedJob, minSalary: number | null): boolean {
  if (minSalary === null) return true;
  const top = salaryTop(job);
  return top !== null && top >= minSalary;
}

function bySalary(a: FeedItem, b: FeedItem): number {
  const topA = salaryTop(a.job);
  const topB = salaryTop(b.job);
  if (topA === null && topB === null) return 0;
  if (topA === null) return 1;
  if (topB === null) return -1;
  return topB - topA;
}

/** A positive, finite threshold enables the filter; anything else disables it. */
function activeMinSalary(value: FeedFilters["minSalary"]): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

/** Every level in the jobs, most common first, ties alphabetical. */
function collectSeniorities(jobs: FeedJob[]): string[] {
  const counts = new Map<string, number>();
  for (const job of jobs) {
    for (const level of job.seniority) counts.set(level, (counts.get(level) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .map(([level]) => level);
}

/**
 * The skills the user misses most often across the given jobs. A skill counts
 * once per job, whether the job requires it or only prefers it. Jobs blocked by
 * the country are left out, and ties go alphabetically.
 */
function collectTopMissing(items: FeedItem[]): MissingSkill[] {
  const counts = new Map<string, number>();

  for (const item of items) {
    if (item.result.countryBlocked) continue;
    const names = new Set([...item.result.missingRequired, ...item.result.missingOptional]);
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort(([a, countA], [b, countB]) => countB - countA || a.localeCompare(b))
    .slice(0, TOP_MISSING_LIMIT)
    .map(([name, count]) => ({ name, count }));
}

function timeOf(item: FeedItem): number {
  return item.job.publishedAt.getTime();
}

function byNewest(a: FeedItem, b: FeedItem): number {
  return timeOf(b) - timeOf(a);
}

/**
 * Builds the jobs feed: judges every job against the user's skills and the
 * chosen country, then filters, counts and sorts without changing the input.
 *
 * `verdictCounts` covers the search, seniority and salary filters but not the
 * verdict filter, so the sidebar always shows how many jobs sit behind each
 * verdict.
 */
export function buildFeed(
  jobs: FeedJob[],
  user: { country: string; skills: string[] },
  filters: FeedFilters,
): Feed {
  const words = searchWords(filters.query);
  const levels = new Set(filters.seniority);
  const chosenVerdicts = new Set(filters.verdicts);
  const chosenFormats = new Set(filters.formats ?? []);
  const chosenLanguage =
    filters.language === "ru" || filters.language === "en" ? filters.language : null;
  const minSalary = activeMinSalary(filters.minSalary);

  const visibleJobs = jobs.filter((job) => visibleInCountry(job, filters.country));
  const judged: FeedItem[] = visibleJobs.map((job) => ({
    job,
    result: judgeJob(
      { location: job.location, skills: job.skills },
      { country: filters.country, skills: user.skills },
    ),
  }));

  const searched = judged.filter(
    (item) =>
      matchesFormat(item.job, chosenFormats) &&
      matchesLanguage(item.job, chosenLanguage) &&
      matchesSearch(item.job, words) &&
      matchesSeniority(item.job, levels) &&
      matchesSalary(item.job, minSalary),
  );

  const verdictCounts: Record<Verdict, number> = { fit: 0, maybe: 0, no: 0 };
  for (const item of searched) verdictCounts[item.result.verdict] += 1;

  const items = searched.filter(
    (item) => chosenVerdicts.size === 0 || chosenVerdicts.has(item.result.verdict),
  );

  items.sort((a, b) => {
    if (filters.sort === "fit") {
      const byVerdict = VERDICT_ORDER[a.result.verdict] - VERDICT_ORDER[b.result.verdict];
      if (byVerdict !== 0) return byVerdict;
    }
    if (filters.sort === "salary") {
      const byPay = bySalary(a, b);
      if (byPay !== 0) return byPay;
    }
    return byNewest(a, b);
  });

  return {
    items,
    total: visibleJobs.length,
    verdictCounts,
    seniorities: collectSeniorities(visibleJobs),
    topMissing: collectTopMissing(searched),
  };
}

function jobKey(source: string, externalId: string): string {
  return `${source}\u0000${externalId}`;
}

/** The description of one stored job, or null when it is not found. */
export async function jobDescription(
  db: Database,
  source: Job["source"],
  externalId: string,
): Promise<string | null> {
  const [row] = await db
    .select({ description: jobsTable.description })
    .from(jobsTable)
    .where(and(eq(jobsTable.source, source), eq(jobsTable.externalId, externalId)))
    .limit(1);
  return row?.description ?? null;
}

/** Reads every stored job together with the skills found in it. */
export async function loadFeedJobs(db: Database): Promise<FeedJob[]> {
  const { description: _, ...columns } = getTableColumns(jobsTable);
  const [rows, skillsByJob] = await Promise.all([
    db
      .select({ ...columns, brandColor: logoColors.color })
      .from(jobsTable)
      .leftJoin(logoColors, eq(logoColors.url, jobsTable.logoUrl))
      .orderBy(desc(jobsTable.publishedAt)),
    listJobSkills(db),
  ]);

  const skills = new Map<string, FoundSkill[]>();
  for (const entry of skillsByJob) {
    skills.set(jobKey(entry.source, entry.externalId), entry.skills);
  }

  return rows.map(({ brandColor, ...row }) => {
    const { description: _, ...job } = toJob({ ...row, description: "" });
    return {
      ...job,
      ...(brandColor ? { brandColor } : {}),
      skills: skills.get(jobKey(job.source, job.externalId)) ?? [],
    };
  });
}
