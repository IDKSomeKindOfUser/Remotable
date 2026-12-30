import { and, desc, eq, getTableColumns, or } from "drizzle-orm";
import type { Database } from "@/db/client";
import { jobs as jobsTable, logoColors } from "@/db/schema";
import { contactsFromText, type LetterContacts } from "@/letters/contacts";
import { antiSpamSentence } from "@/letters/template";
import { markKey } from "@/marks/marks";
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
  /** Absent, null or not positive means any age. */
  maxAgeDays?: number | null;
};

export type SendContacts = {
  email: string | null;
  telegram: string | null;
  spam?: string;
};

export type FeedItem = {
  job: FeedJob;
  result: VerdictResult;
  variants?: FeedItem[];
  send?: SendContacts;
  /** Packed send contacts; opened in the browser, never sent as plain text. */
  contact?: string;
};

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
const DAY_MS = 86_400_000;

const LEGAL_FORMS = new Set([
  "inc",
  "llc",
  "ltd",
  "limited",
  "gmbh",
  "corp",
  "corporation",
  "plc",
  "ag",
  "bv",
  "sas",
  "srl",
  "ооо",
  "оао",
  "зао",
  "пао",
  "ао",
  "ип",
  "осоо",
  "тоо",
]);

const PLACEHOLDER_COMPANIES = new Set(["unknown", "confidential", "stealth", "не указан"]);

/** Rows with one title share a card only when this share of their skill names is common. */
const SAME_JOB_SKILLS = 0.7;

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

function matchesAge(job: FeedJob, maxAgeDays: number | null, now: number): boolean {
  if (maxAgeDays === null) return true;
  const ageDays = Math.floor((now - job.publishedAt.getTime()) / DAY_MS);
  return ageDays <= maxAgeDays;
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

/** A positive, finite number of days enables the filter; anything else disables it. */
function activeMaxAgeDays(value: FeedFilters["maxAgeDays"]): number | null {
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

function bySort(sort: FeedFilters["sort"]): (a: FeedItem, b: FeedItem) => number {
  return (a, b) => {
    if (sort === "fit") {
      const byVerdict = VERDICT_ORDER[a.result.verdict] - VERDICT_ORDER[b.result.verdict];
      if (byVerdict !== 0) return byVerdict;
    }
    if (sort === "salary") {
      const byPay = bySalary(a, b);
      if (byPay !== 0) return byPay;
    }
    return byNewest(a, b);
  };
}

/** Lowercase, ё as е, punctuation treated as a separator, legal forms dropped. */
function companyKey(company: string): string {
  return company
    .toLowerCase()
    .replaceAll("ё", "е")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter((word) => word !== "" && !LEGAL_FORMS.has(word))
    .join(" ");
}

/** Lowercase, ё as е, punctuation except + and # treated as a separator. */
function titleKey(title: string): string {
  return title
    .toLowerCase()
    .replaceAll("ё", "е")
    .split(/[^\p{L}\p{M}\p{N}+#]+/u)
    .filter((word) => word !== "")
    .join(" ");
}

function seniorityKey(levels: string[]): string {
  return JSON.stringify([...new Set(levels)].sort());
}

function groupKey(row: FeedItem): string | null {
  const company = companyKey(row.job.company);
  if (company === "" || PLACEHOLDER_COMPANIES.has(company)) return null;
  return JSON.stringify([company, titleKey(row.job.title), seniorityKey(row.job.seniority)]);
}

/** Best verdict first, then unblocked, newest, source and externalId. */
function compareCardRows(a: FeedItem, b: FeedItem): number {
  const byVerdict = VERDICT_ORDER[a.result.verdict] - VERDICT_ORDER[b.result.verdict];
  if (byVerdict !== 0) return byVerdict;
  if (a.result.countryBlocked !== b.result.countryBlocked) {
    return a.result.countryBlocked ? 1 : -1;
  }
  const byDate = byNewest(a, b);
  if (byDate !== 0) return byDate;
  if (a.job.source !== b.job.source) return a.job.source < b.job.source ? -1 : 1;
  if (a.job.externalId !== b.job.externalId) return a.job.externalId < b.job.externalId ? -1 : 1;
  return 0;
}

/**
 * One title often covers different jobs (billing support and voice support), so
 * rows stay together only when their skill names mostly coincide.
 */
function similarSkills(a: FeedItem, b: FeedItem): boolean {
  const first = new Set(a.job.skills.map((skill) => skill.name));
  const second = new Set(b.job.skills.map((skill) => skill.name));
  const shared = [...first].filter((name) => second.has(name)).length;
  const all = first.size + second.size - shared;
  return all === 0 || shared / all >= SAME_JOB_SKILLS;
}

/** Each row joins the first group whose best row has similar skills, or starts its own. */
function splitBySkills(rows: FeedItem[]): FeedItem[][] {
  const groups: [FeedItem, ...FeedItem[]][] = [];
  for (const row of [...rows].sort(compareCardRows)) {
    const group = groups.find(([main]) => similarSkills(main, row));
    if (group) group.push(row);
    else groups.push([row]);
  }
  return groups;
}

/** Splits rows into groups, best row first; rows without a usable key stay alone. */
function groupRows(rows: FeedItem[]): FeedItem[][] {
  const buckets = new Map<string, FeedItem[]>();
  const groups: FeedItem[][] = [];

  for (const row of rows) {
    const key = groupKey(row);
    if (key === null) {
      groups.push([row]);
      continue;
    }
    const existing = buckets.get(key);
    if (existing) {
      existing.push(row);
    } else {
      const bucket = [row];
      buckets.set(key, bucket);
      groups.push(bucket);
    }
  }

  return groups.flatMap(splitBySkills);
}

/** One card for a group: the best row, with the others as variants. */
function toCard([main, ...others]: FeedItem[]): FeedItem[] {
  if (main === undefined) return [];
  const card: FeedItem = { job: main.job, result: main.result };
  if (others.length > 0) {
    card.variants = others.map((variant) => ({ job: variant.job, result: variant.result }));
  }
  return [card];
}

/**
 * Builds the jobs feed: judges every job against the user's skills and the
 * chosen country, then filters, counts and sorts without changing the input.
 *
 * `verdictCounts` covers the search, seniority, age and salary filters but not
 * the verdict filter, so the sidebar always shows how many jobs sit behind each
 * verdict. Jobs the visitor put away (`hidden`) are left out of every count.
 */
export function buildFeed(
  jobs: FeedJob[],
  user: { country: string; skills: string[] },
  filters: FeedFilters,
  options?: { group?: boolean; now?: Date; hidden?: (key: string) => boolean },
): Feed {
  const words = searchWords(filters.query);
  const levels = new Set(filters.seniority);
  const chosenVerdicts = new Set(filters.verdicts);
  const chosenFormats = new Set(filters.formats ?? []);
  const chosenLanguage =
    filters.language === "ru" || filters.language === "en" ? filters.language : null;
  const minSalary = activeMinSalary(filters.minSalary);
  const maxAgeDays = activeMaxAgeDays(filters.maxAgeDays);
  const now = (options?.now ?? new Date()).getTime();

  const visibleJobs = jobs.filter((job) => visibleInCountry(job, filters.country));
  const judged: FeedItem[] = visibleJobs.map((job) => ({
    job,
    result: judgeJob(
      { location: job.location, skills: job.skills },
      { country: filters.country, skills: user.skills },
    ),
  }));

  // Grouped once, before the filters, so a filter never splits one card into two.
  const allGroups = options?.group === true ? groupRows(judged) : judged.map((row) => [row]);
  const isHidden = options?.hidden ?? (() => false);
  // One row put away takes its whole card with it, whatever the filters leave.
  const groups = allGroups.filter(
    (group) => !group.some(({ job }) => isHidden(markKey(job.source, job.externalId))),
  );

  const searched = groups
    .flat()
    .filter(
      (item) =>
        matchesFormat(item.job, chosenFormats) &&
        matchesLanguage(item.job, chosenLanguage) &&
        matchesSearch(item.job, words) &&
        matchesSeniority(item.job, levels) &&
        matchesSalary(item.job, minSalary) &&
        matchesAge(item.job, maxAgeDays, now),
    );

  const sort = bySort(filters.sort);

  if (options?.group === true) {
    const shown = new Set(searched);
    const cards = groups.flatMap((group) => toCard(group.filter((row) => shown.has(row))));
    const verdictCounts: Record<Verdict, number> = { fit: 0, maybe: 0, no: 0 };
    for (const card of cards) verdictCounts[card.result.verdict] += 1;

    const items = cards.filter(
      (card) => chosenVerdicts.size === 0 || chosenVerdicts.has(card.result.verdict),
    );
    items.sort(sort);

    return {
      items,
      total: groups.length,
      verdictCounts,
      seniorities: collectSeniorities(visibleJobs),
      topMissing: collectTopMissing(cards),
    };
  }

  const verdictCounts: Record<Verdict, number> = { fit: 0, maybe: 0, no: 0 };
  for (const item of searched) verdictCounts[item.result.verdict] += 1;

  const items = searched.filter(
    (item) => chosenVerdicts.size === 0 || chosenVerdicts.has(item.result.verdict),
  );

  items.sort(sort);

  return {
    items,
    total: groups.length,
    verdictCounts,
    seniorities: collectSeniorities(visibleJobs),
    topMissing: collectTopMissing(searched),
  };
}

/**
 * One card per group of mark keys, in the same order: its rows are judged, sorted
 * like feed cards and folded into one card with variants. Null when no row is left.
 * No country or format visibility rule applies here: marked jobs always show.
 */
export function markedCards(
  jobs: FeedJob[],
  user: { country: string; skills: string[] },
  groups: string[][],
): (FeedItem | null)[] {
  const byKey = new Map<string, FeedJob>();
  for (const job of jobs) {
    byKey.set(markKey(job.source, job.externalId), job);
  }
  return groups.map((keys) => {
    const seen = new Set<string>();
    const rows: FeedItem[] = [];
    for (const key of keys) {
      if (seen.has(key)) continue;
      seen.add(key);
      const job = byKey.get(key);
      if (job === undefined) continue;
      rows.push({
        job,
        result: judgeJob(
          { location: job.location, skills: job.skills },
          { country: user.country, skills: user.skills },
        ),
      });
    }
    if (rows.length === 0) return null;
    rows.sort(compareCardRows);
    return toCard(rows)[0] ?? null;
  });
}

function jobKey(source: string, externalId: string): string {
  return `${source}\u0000${externalId}`;
}

function contactRow(
  item: FeedItem,
  descriptions: Map<string, string>,
): { contacts: LetterContacts; description: string } | null {
  for (const row of [item, ...(item.variants ?? [])]) {
    const description = descriptions.get(jobKey(row.job.source, row.job.externalId));
    if (description === undefined) continue;
    const contacts = contactsFromText(description);
    if (contacts.email !== null || contacts.telegram !== null) {
      return { contacts, description };
    }
  }
  return null;
}

/** Adds direct send contacts to cards without changing the input or exposing descriptions. */
export async function withSendContacts(db: Database, items: FeedItem[]): Promise<FeedItem[]> {
  const refs = new Map<string, { source: Job["source"]; externalId: string }>();
  for (const item of items) {
    for (const row of [item, ...(item.variants ?? [])]) {
      refs.set(jobKey(row.job.source, row.job.externalId), {
        source: row.job.source,
        externalId: row.job.externalId,
      });
    }
  }
  if (refs.size === 0) return items;

  const descriptions = new Map<string, string>();
  try {
    const conditions = [...refs.values()].map(({ source, externalId }) =>
      and(eq(jobsTable.source, source), eq(jobsTable.externalId, externalId)),
    );
    const rows = await db
      .select({
        source: jobsTable.source,
        externalId: jobsTable.externalId,
        description: jobsTable.description,
      })
      .from(jobsTable)
      .where(or(...conditions));
    for (const row of rows) {
      descriptions.set(jobKey(row.source, row.externalId), row.description);
    }
  } catch {
    return items;
  }

  return items.map((item) => {
    const selected = contactRow(item, descriptions);
    if (selected === null) return item;
    const spam = antiSpamSentence(selected.description);
    const send: SendContacts = {
      email: selected.contacts.email,
      telegram: selected.contacts.telegram,
      ...(spam === null ? {} : { spam }),
    };
    return { ...item, send };
  });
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
