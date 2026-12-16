import type { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import type { FetchText } from "./source";

export const expiresInWeek = (from: Date = new Date(Date.now())): Date =>
  new Date(from.getTime() + 7 * 24 * 60 * 60 * 1000);
export const locationFromCountries = (countries: string[]): JobLocation =>
  countries.length > 0 ? { kind: "countries", countries } : { kind: "unknown" };
export const positive = (value: number | null | undefined): number | null =>
  value !== null && value !== undefined && value > 0 ? value : null;

export function parseItems<T>(
  items: unknown[],
  schema: z.ZodType<T>,
  name: string,
  options?: { requireItems?: boolean },
): T[] {
  const parsed = items
    .map((item) => schema.safeParse(item))
    .flatMap((result) => (result.success ? [result.data] : []));
  if (parsed.length === 0 && (items.length > 0 || options?.requireItems === true)) {
    throw new Error(`${name} changed its job format`);
  }
  return parsed;
}

export async function collectPages<T>(
  fetchText: FetchText,
  options: {
    name: string;
    schema: z.ZodType<T>;
    urls: string[];
    page: (json: unknown) => { items: unknown[]; done: boolean };
    keep: (data: T) => boolean;
    toJob: (data: T) => Job;
  },
): Promise<Job[]> {
  const { name, schema, urls, page, keep, toJob } = options;
  const jobs: Job[] = [];
  for (const url of urls) {
    const body = await fetchText(url);
    const { items, done } = page(JSON.parse(body));
    for (const data of parseItems(items, schema, name)) {
      if (keep(data)) jobs.push(toJob(data));
    }
    if (done) break;
  }
  return jobs;
}
