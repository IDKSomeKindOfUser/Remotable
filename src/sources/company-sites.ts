import { convert } from "html-to-text";
import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

export type Board = { token: string; name: string };

// A board lists only open jobs and is re-collected on every run.
const EXPIRES_IN_MS = 7 * 24 * 60 * 60 * 1000;

const GREENHOUSE_BOARDS: Board[] = [
  { token: "gitlab", name: "GitLab" },
  { token: "wikimedia", name: "Wikimedia Foundation" },
  { token: "dropbox", name: "Dropbox" },
  { token: "grafanalabs", name: "Grafana Labs" },
  { token: "mozilla", name: "Mozilla" },
  { token: "twilio", name: "Twilio" },
  { token: "coinbase", name: "Coinbase" },
  { token: "reddit", name: "Reddit" },
  { token: "netlify", name: "Netlify" },
  { token: "samsara", name: "Samsara" },
];

const LEVER_BOARDS: Board[] = [
  { token: "ro", name: "Ro" },
  { token: "binance", name: "Binance" },
];

const ASHBY_BOARDS: Board[] = [
  { token: "ashby", name: "Ashby" },
  { token: "linear", name: "Linear" },
  { token: "notion", name: "Notion" },
  { token: "ramp", name: "Ramp" },
  { token: "supabase", name: "Supabase" },
  { token: "posthog", name: "PostHog" },
  { token: "clickhouse", name: "ClickHouse" },
  { token: "vanta", name: "Vanta" },
  { token: "zapier", name: "Zapier" },
  { token: "cohere", name: "Cohere" },
  { token: "temporal", name: "Temporal" },
  { token: "openai", name: "OpenAI" },
];

const greenhouseFeedSchema = z.object({ jobs: z.array(z.unknown()) });

const greenhouseJobSchema = z.object({
  id: z.number(),
  absolute_url: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  location: z.object({ name: z.string() }),
  content: z.string(),
  first_published: z.coerce.date(),
});

type GreenhouseJob = z.infer<typeof greenhouseJobSchema>;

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

function toGreenhouseJob(job: GreenhouseJob, board: Board): Job {
  return {
    source: "company",
    externalId: `greenhouse:${board.token}:${job.id}`,
    url: job.absolute_url,
    title: job.title,
    company: board.name,
    description: htmlToText(decodeHtml(job.content)),
    location: toLocation(job.location.name),
    seniority: levelsFromTitle(job.title),
    salary: null,
    publishedAt: job.first_published,
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
  };
}

const leverFeedSchema = z.array(z.unknown());

const leverJobSchema = z.object({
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

type LeverJob = z.infer<typeof leverJobSchema>;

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

function toLeverJob(job: LeverJob, board: Board): Job {
  const allLocations = job.categories.allLocations ?? [];
  const place = allLocations.length > 0 ? allLocations.join("; ") : (job.categories.location ?? "");
  return {
    source: "company",
    externalId: `lever:${board.token}:${job.id}`,
    url: job.hostedUrl,
    title: job.text,
    company: board.name,
    description: job.descriptionPlain,
    location: toLocation(place),
    seniority: levelsFromTitle(job.text),
    salary: null,
    publishedAt: new Date(job.createdAt),
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
  };
}

const ashbyFeedSchema = z.object({ jobs: z.array(z.unknown()) });

const ashbyJobSchema = z.object({
  id: z.string(),
  jobUrl: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  location: z.string(),
  isRemote: z.boolean(),
  secondaryLocations: z.array(z.object({ location: z.string() })),
  descriptionHtml: z.string(),
  publishedAt: z.coerce.date(),
});

type AshbyJob = z.infer<typeof ashbyJobSchema>;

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

function toAshbyJob(job: AshbyJob, board: Board): Job {
  const place = [job.location, ...job.secondaryLocations.map((item) => item.location)].join("; ");
  return {
    source: "company",
    externalId: `ashby:${board.token}:${job.id}`,
    url: job.jobUrl,
    title: job.title,
    company: board.name,
    description: htmlToText(job.descriptionHtml),
    location: toLocation(place),
    seniority: levelsFromTitle(job.title),
    salary: null,
    publishedAt: job.publishedAt,
    expiresAt: new Date(Date.now() + EXPIRES_IN_MS),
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
