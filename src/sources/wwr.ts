import { countries } from "countries-list";
import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromTitle } from "./level";
import type { FetchText } from "./source";

const CATEGORIES = [
  "full-stack-programming",
  "back-end-programming",
  "front-end-programming",
  "devops-sysadmin",
];

export const parser = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  isArray: (name) => name === "item",
  // Long descriptions hold far more entities than the default limit allows.
  processEntities: { enabled: true, maxTotalExpansions: 10_000_000, maxExpandedLength: 50_000_000 },
});

const feedSchema = z.object({
  rss: z.object({ channel: z.object({ item: z.array(z.unknown()) }) }),
});

export const itemSchema = z.object({
  guid: z.string(),
  link: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  region: z.string(),
  country: z.string(),
  description: z.string(),
  pubDate: z.coerce.date(),
  expires_at: z.coerce.date(),
  "media:content": z.unknown().optional(),
});

type Item = z.infer<typeof itemSchema>;

export async function collectWwr(fetchText: FetchText): Promise<Job[]> {
  const found = new Map<string, Job>();
  for (const category of CATEGORIES) {
    const body = await fetchText(
      `https://weworkremotely.com/categories/remote-${category}-jobs.rss`,
    );
    const items = feedSchema.parse(parser.parse(body)).rss.channel.item;
    const jobs = items.map((item) => itemSchema.safeParse(item)).filter((result) => result.success);
    if (jobs.length === 0) throw new Error("We Work Remotely changed its job format");
    for (const { data } of jobs) {
      const job = toJob(data);
      if (isTechTitle(job.title)) found.set(job.externalId, job);
    }
  }
  return [...found.values()];
}

/** "Headquarters: Remote - US" in the text is a hiring rule and beats the region field. */
function headquartersCountry(description: string): string[] {
  const code = /Headquarters:\s*Remote\s*-\s*([A-Z]{2})\b/.exec(description)?.[1];
  return code && code in countries ? [code] : [];
}

function toLocation({ region, country }: Item, description: string): JobLocation {
  const restricted = headquartersCountry(description);
  if (restricted.length > 0) return { kind: "countries", countries: restricted };
  const listed = countryFlags(country);
  if (listed.length > 0) return { kind: "countries", countries: listed };
  if (region === "Anywhere in the World") return { kind: "worldwide" };
  const countries = countriesIn(region);
  return countries.length > 0 ? { kind: "countries", countries } : { kind: "unknown" };
}

/** A flag emoji is the country's ISO code written in special letters. */
function countryFlags(text: string): string[] {
  const flags = text.match(/\p{Regional_Indicator}{2}/gu) ?? [];
  return flags.map((flag) =>
    [...flag]
      .map((letter) => String.fromCodePoint((letter.codePointAt(0) ?? 0) - 0x1f1e6 + 65))
      .join(""),
  );
}

function logoOf(value: unknown): string | undefined {
  if (value === null || typeof value !== "object") return undefined;
  const url = (value as Record<string, unknown>)["@_url"];
  return typeof url === "string" && url !== "" ? url : undefined;
}

export function toJob(item: Item): Job {
  const [company = "", ...title] = item.title.split(": ");
  const description = htmlToText(item.description);
  const logo = logoOf(item["media:content"]);
  return {
    source: "wwr",
    externalId: item.guid,
    url: item.link,
    title: title.join(": "),
    company,
    description,
    location: toLocation(item, description),
    seniority: levelsFromTitle(title.join(": ")),
    salary: salaryFromText(description),
    publishedAt: item.pubDate,
    expiresAt: item.expires_at,
    ...(logo ? { logo } : {}),
  };
}
