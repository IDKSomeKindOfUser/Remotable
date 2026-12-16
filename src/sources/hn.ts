import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

const API = "https://hn.algolia.com/api/v1";
const LIFETIME_MS = 45 * 24 * 60 * 60 * 1000;
/** People who look for work and headers that start with the job title. */
const NOT_COMPANY = /^seeking\b|\b(engineer|developer)s?\b/i;

const searchSchema = z.object({
  hits: z.array(z.object({ objectID: z.string(), title: z.string() })),
});

export const commentSchema = z.object({
  id: z.number(),
  created_at: z.coerce.date(),
  text: z.string().nullable(),
});

const threadSchema = z.object({
  children: z.array(commentSchema),
});

export type Comment = { id: number; created_at: Date; text: string };

export async function collectHn(fetchText: FetchText): Promise<Job[]> {
  const search = await fetchText(`${API}/search_by_date?tags=story,author_whoishiring`);
  const hiring = searchSchema
    .parse(JSON.parse(search))
    .hits.find(({ title }) => title.includes("Who is hiring?"));
  if (!hiring) throw new Error("Hacker News has no hiring thread");

  const thread = await fetchText(`${API}/items/${hiring.objectID}`);
  return threadSchema
    .parse(JSON.parse(thread))
    .children.map(({ text, ...comment }) => (text ? toJob({ ...comment, text }) : null))
    .filter((job) => job !== null);
}

/** Expects the customary first line: "Company | Job title | Place | REMOTE (who can apply) | …". */
export function toJob({ id, created_at, text }: Comment): Job | null {
  const [header = ""] = htmlToText(text.split("<p>")[0] ?? "").split("\n");
  const [first = "", ...parts] = header
    .split(header.includes("|") ? "|" : /\s[–—-]{1,2}\s/)
    .map((part) => part.trim());
  const company = first.replace(/\s*\(https?:[^)]*\)/, "");
  const title = parts.find(isTechTitle);
  const remote = parts.filter((part) => /\bremote\b/i.test(part)).join("; ");

  const isRemote = remote !== "" && !/\b(no|not|non|part|potentially)[ -]remote\b/i.test(remote);
  if (!title || !isRemote || NOT_COMPANY.test(company)) return null;
  const description = htmlToText(text);
  return {
    source: "hn",
    externalId: String(id),
    url: `https://news.ycombinator.com/item?id=${id}`,
    title,
    company,
    description,
    location: toLocation(remote),
    seniority: levelsFromTitle(title),
    salary: salaryFromText(description),
    publishedAt: created_at,
    expiresAt: new Date(created_at.getTime() + LIFETIME_MS),
  };
}

function toLocation(remote: string): JobLocation {
  // In "Athens, Greece / REMOTE" the place is the office, not a limit for remote workers.
  const place = remote.replace(/^.*(\/|\bor)\s*(?=remote\b)/i, "");
  if (/\b(worldwide|global(ly)?)\b/i.test(place)) return { kind: "worldwide" };
  if (/time ?zones?|overlap|\bhours\b|prefer/i.test(place)) return { kind: "unknown" };
  const countries = countriesIn(place);
  if (countries.length > 0) return { kind: "countries", countries };
  return /\banywhere$|\banywhere in the world\b|\(anywhere\)/i.test(place)
    ? { kind: "worldwide" }
    : { kind: "unknown" };
}
