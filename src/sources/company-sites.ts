import { convert } from "html-to-text";
import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

export type Board = { token: string; name: string; domain?: string };

function boardLogo(board: Board): string | undefined {
  return board.domain
    ? `https://www.google.com/s2/favicons?domain=${board.domain}&sz=128`
    : undefined;
}

// A board lists only open jobs and is re-collected on every run.
const EXPIRES_IN_MS = 7 * 24 * 60 * 60 * 1000;

export const GREENHOUSE_BOARDS: Board[] = [
  { token: "gitlab", name: "GitLab", domain: "gitlab.com" },
  { token: "wikimedia", name: "Wikimedia Foundation", domain: "wikimediafoundation.org" },
  { token: "dropbox", name: "Dropbox", domain: "dropbox.com" },
  { token: "grafanalabs", name: "Grafana Labs", domain: "grafana.com" },
  { token: "mozilla", name: "Mozilla", domain: "mozilla.org" },
  { token: "twilio", name: "Twilio", domain: "twilio.com" },
  { token: "coinbase", name: "Coinbase", domain: "coinbase.com" },
  { token: "reddit", name: "Reddit", domain: "reddit.com" },
  { token: "netlify", name: "Netlify", domain: "netlify.com" },
  { token: "samsara", name: "Samsara", domain: "samsara.com" },
];

export const LEVER_BOARDS: Board[] = [
  { token: "ro", name: "Ro", domain: "ro.co" },
  { token: "binance", name: "Binance", domain: "binance.com" },
];

export const ASHBY_BOARDS: Board[] = [
  { token: "ashby", name: "Ashby", domain: "ashbyhq.com" },
  { token: "linear", name: "Linear", domain: "linear.app" },
  { token: "notion", name: "Notion", domain: "notion.so" },
  { token: "ramp", name: "Ramp", domain: "ramp.com" },
  { token: "supabase", name: "Supabase", domain: "supabase.com" },
  { token: "posthog", name: "PostHog", domain: "posthog.com" },
  { token: "clickhouse", name: "ClickHouse", domain: "clickhouse.com" },
  { token: "vanta", name: "Vanta", domain: "vanta.com" },
  { token: "zapier", name: "Zapier", domain: "zapier.com" },
  { token: "cohere", name: "Cohere", domain: "cohere.com" },
  { token: "temporal", name: "Temporal", domain: "temporal.io" },
  { token: "openai", name: "OpenAI", domain: "openai.com" },
];

const greenhouseFeedSchema = z.object({ jobs: z.array(z.unknown()) });

export const greenhouseJobSchema = z.object({
  id: z.number(),
  absolute_url: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  location: z.object({ name: z.string() }),
  content: z.string(),
  first_published: z.coerce.date(),
});

export type GreenhouseJob = z.infer<typeof greenhouseJobSchema>;

export async function collectGreenhouse(fetchText: FetchText, boards: Board[]): Promise<Job[]> {
  const jobs: Job[] = [];
  for (const board of boards) {
    const body = await fetchText(
      `https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs?content=true`,
    );
    const items = greenhouseFeedSchema.parse(JSON.parse(body)).jobs;
    const parsed = items
      .map((item) => greenhouseJobSchema.safeParse(item))
      .filter((result) => result.success);
    if (items.length > 0 && parsed.length === 0) {
      throw new Error("Greenhouse changed its job format");
    }
    for (const { data } of parsed) {
      if (!isTechTitle(data.title) || !/remote/i.test(data.location.name)) continue;
      jobs.push(toGreenhouseJob(data, board));
    }
  }
  return jobs;
}

/** Greenhouse escapes the whole HTML document, so decode it before stripping tags. */
function decodeHtml(html: string): string {
  return convert(html, { wordwrap: false });
}

export function toGreenhouseJob(job: GreenhouseJob, board: Board): Job {
  const description = htmlToText(decodeHtml(job.content));
  const logo = boardLogo(board);
  return {
    source: "company",
    externalId: `greenhouse:${board.token}:${job.id}`,
    url: job.absolute_url,
    title: job.title,
    company: board.name,
    description,
    location: toLocation(job.location.name),
    seniority: levelsFromTitle(job.title),
    salary: salaryFromText(description),
    publishedAt: job.first_published,
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
    ...(logo ? { logo } : {}),
  };
}

const leverFeedSchema = z.array(z.unknown());

export const leverJobSchema = z.object({
  id: z.string(),
  hostedUrl: z.url({ protocol: /^https?$/ }),
  text: z.string(),
  workplaceType: z.string(),
  country: z.string().optional(),
  categories: z.object({
    location: z.string().optional(),
    allLocations: z.array(z.string()).optional(),
  }),
  descriptionPlain: z.string(),
  createdAt: z.number(),
});

export type LeverJob = z.infer<typeof leverJobSchema>;

export async function collectLever(fetchText: FetchText, boards: Board[]): Promise<Job[]> {
  const jobs: Job[] = [];
  for (const board of boards) {
    const body = await fetchText(`https://api.lever.co/v0/postings/${board.token}?mode=json`);
    const items = leverFeedSchema.parse(JSON.parse(body));
    const parsed = items
      .map((item) => leverJobSchema.safeParse(item))
      .filter((result) => result.success);
    if (items.length > 0 && parsed.length === 0) throw new Error("Lever changed its job format");
    for (const { data } of parsed) {
      if (!isTechTitle(data.text) || data.workplaceType !== "remote") continue;
      jobs.push(toLeverJob(data, board));
    }
  }
  return jobs;
}

export function toLeverJob(job: LeverJob, board: Board): Job {
  const allLocations = job.categories.allLocations ?? [];
  const place = allLocations.length > 0 ? allLocations.join("; ") : (job.categories.location ?? "");
  const logo = boardLogo(board);
  return {
    source: "company",
    externalId: `lever:${board.token}:${job.id}`,
    url: job.hostedUrl,
    title: job.text,
    company: board.name,
    description: job.descriptionPlain,
    location: toLocation(place),
    seniority: levelsFromTitle(job.text),
    salary: salaryFromText(job.descriptionPlain),
    publishedAt: new Date(job.createdAt),
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
    ...(logo ? { logo } : {}),
  };
}

const ashbyFeedSchema = z.object({ jobs: z.array(z.unknown()) });

export const ashbyJobSchema = z.object({
  id: z.string(),
  jobUrl: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  location: z.string(),
  isRemote: z.boolean(),
  secondaryLocations: z.array(z.object({ location: z.string() })),
  descriptionHtml: z.string(),
  publishedAt: z.coerce.date(),
});

export type AshbyJob = z.infer<typeof ashbyJobSchema>;

export async function collectAshby(fetchText: FetchText, boards: Board[]): Promise<Job[]> {
  const jobs: Job[] = [];
  for (const board of boards) {
    const body = await fetchText(`https://api.ashbyhq.com/posting-api/job-board/${board.token}`);
    const items = ashbyFeedSchema.parse(JSON.parse(body)).jobs;
    const parsed = items
      .map((item) => ashbyJobSchema.safeParse(item))
      .filter((result) => result.success);
    if (items.length > 0 && parsed.length === 0) throw new Error("Ashby changed its job format");
    for (const { data } of parsed) {
      if (!isTechTitle(data.title) || data.isRemote !== true) continue;
      jobs.push(toAshbyJob(data, board));
    }
  }
  return jobs;
}

export function toAshbyJob(job: AshbyJob, board: Board): Job {
  const place = [job.location, ...job.secondaryLocations.map((item) => item.location)].join("; ");
  const description = htmlToText(job.descriptionHtml);
  const logo = boardLogo(board);
  return {
    source: "company",
    externalId: `ashby:${board.token}:${job.id}`,
    url: job.jobUrl,
    title: job.title,
    company: board.name,
    description,
    location: toLocation(place),
    seniority: levelsFromTitle(job.title),
    salary: salaryFromText(description),
    publishedAt: job.publishedAt,
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
    ...(logo ? { logo } : {}),
  };
}

function toLocation(text: string): JobLocation {
  const countries = countriesIn(text);
  if (countries.length > 0) return { kind: "countries", countries };
  if (/anywhere|worldwide/i.test(text)) return { kind: "worldwide" };
  return { kind: "unknown" };
}

export async function collectCompanySites(fetchText: FetchText): Promise<Job[]> {
  const groups = [
    { collect: collectGreenhouse, boards: GREENHOUSE_BOARDS },
    { collect: collectLever, boards: LEVER_BOARDS },
    { collect: collectAshby, boards: ASHBY_BOARDS },
  ];

  const jobs: Job[] = [];
  let firstError: unknown;
  let succeeded = 0;
  for (const { collect, boards } of groups) {
    for (const board of boards) {
      try {
        jobs.push(...(await collect(fetchText, [board])));
        succeeded += 1;
      } catch (error) {
        if (firstError === undefined) firstError = error;
      }
    }
  }
  if (succeeded === 0 && firstError !== undefined) throw firstError;
  return jobs;
}
