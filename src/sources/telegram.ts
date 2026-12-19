import { countries } from "countries-list";
import type { Job, JobLocation } from "@/jobs/job";
import { countriesIn } from "@/jobs/places";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { htmlToText } from "./html";
import { levelsFromPost, levelsFromTitle } from "./level";
import { expiresInWeek, locationFromCountries } from "./shared";
import type { FetchText } from "./source";
import { parseChannelPost } from "./telegram-post";

const CHANNELS = ["Remoteit", "remotejobss"] as const;

/** English words that are also two-letter country codes and never mean a country here. */
const NOT_COUNTRY_CODES = new Set([
  "AN",
  "AS",
  "AT",
  "BE",
  "DO",
  "GO",
  "IF",
  "IN",
  "IS",
  "IT",
  "NO",
  "OF",
  "ON",
  "OR",
  "SO",
  "TO",
  "UP",
]);

export type Message = { id: string; date: string; text: string; applyUrl?: string | null };

/** Splits a Telegram web-preview page into its message blocks. */
export function messages(body: string): Message[] {
  return body
    .split(/data-post="/)
    .slice(1)
    .map((block) => {
      const id = block.slice(0, block.indexOf('"'));
      const date = /<time datetime="([^"]+)"/.exec(block)?.[1] ?? "";
      const textHtml = /<div class="tgme_widget_message_text[^>]*dir="auto">([\s\S]*?)<\/div>/.exec(
        block,
      )?.[1];
      const applyUrl = /url_button" href="([^"]+)"/.exec(block)?.[1] ?? null;
      return { id, date, text: textHtml ? htmlToText(textHtml) : "", applyUrl };
    });
}

/** A country code in the post becomes the list of countries; a global post is worldwide. */
function toLocation(text: string): JobLocation {
  if (/global|worldwide|anywhere/i.test(text)) return { kind: "worldwide" };
  const codes = [
    ...new Set([
      ...[...text.matchAll(/\b[A-Z]{2}\b/g)]
        .map((match) => match[0])
        .filter((code) => code in countries && !NOT_COUNTRY_CODES.has(code)),
      ...countriesIn(text),
    ]),
  ].sort();
  return locationFromCountries(codes);
}

function build(
  post: Message,
  title: string,
  company: string,
  location: JobLocation,
  description = post.text,
): Job | null {
  // Without a date the job cannot be sorted or expired.
  const publishedAt = new Date(post.date);
  if (Number.isNaN(publishedAt.getTime())) return null;
  return {
    source: "telegram",
    externalId: post.id,
    url: `https://t.me/${post.id}`,
    title,
    company,
    description,
    location,
    seniority: levelsFromTitle(title),
    salary: salaryFromText(description),
    publishedAt,
    expiresAt: expiresInWeek(publishedAt),
  };
}

/** @Remoteit posts look like "TITLE | LOCATION | COMPANY". */
export function fromRemoteit(post: Message): Job | null {
  const firstLine = post.text.split("\n")[0] ?? "";
  const match = /^(.+?)\s*\|\s*(.+?)\s*\|\s*(.+)$/.exec(firstLine);
  if (!match) return null;
  const [, rawTitle, rawLocation, rawCompany] = match;
  if (rawTitle === undefined || rawLocation === undefined || rawCompany === undefined) return null;
  const title = rawTitle.trim();
  if (!isTechTitle(title)) return null;
  const [companyPart] = rawCompany.split(/\s+#|\s+https?:\/\//);
  if (companyPart === undefined) return null;
  const company = companyPart.trim();
  return build(post, title, company, toLocation(rawLocation.trim()));
}

/** @remotejobss posts have a "JOB OPPORTUNITY" card and an "Apply Now" button. */
export function fromRemotejobss(post: Message): Job | null {
  const title = /🚀\s*(.+?)\s*\n/.exec(post.text)?.[1]?.trim();
  const company = /🏢\s*Company:\s*(.+?)\s*\n/.exec(post.text)?.[1]?.trim();
  if (!title || !company || !isTechTitle(title)) return null;
  const description = post.applyUrl ? `${post.text}\nApply: ${post.applyUrl}` : post.text;
  return build(post, title, company, { kind: "unknown" }, description);
}

/** Currency for a Russian salary without a currency, taken from the vacancy's country. */
function defaultSalaryCurrency(location: JobLocation): string {
  if (location.kind !== "countries" || location.countries.length !== 1) return "RUB";
  const byCountry: Record<string, string> = { KZ: "KZT", KG: "KGS", UZ: "UZS", BY: "BYN" };
  return byCountry[location.countries[0] ?? ""] ?? "RUB";
}

/** Parses a channel post written in Russian or English, without the channel's own layout. */
export function fromChannelPost(post: Message): Job | null {
  const parts = parseChannelPost(post.text);
  if (!parts) return null;
  const publishedAt = new Date(post.date);
  if (Number.isNaN(publishedAt.getTime())) return null;

  const job: Job = {
    source: "telegram",
    externalId: post.id,
    url: `https://t.me/${post.id}`,
    title: parts.title,
    company: parts.company,
    description: post.text,
    location: parts.location,
    seniority: levelsFromPost(parts.title, post.text),
    salary: salaryFromText(post.text, { defaultCurrency: defaultSalaryCurrency(parts.location) }),
    publishedAt,
    expiresAt: expiresInWeek(publishedAt),
  };
  if (parts.workFormat !== "remote") job.workFormat = parts.workFormat;
  if (parts.city !== null && (parts.workFormat === "hybrid" || parts.workFormat === "office")) {
    job.city = parts.city;
  }
  return job;
}

export async function collectTelegram(fetchText: FetchText): Promise<Job[]> {
  const jobs: Job[] = [];
  let messageCount = 0;
  let datedCount = 0;
  for (const channel of CHANNELS) {
    const body = await fetchText(`https://t.me/s/${channel}`);
    const found = messages(body);
    messageCount += found.length;
    datedCount += found.filter((post) => post.date !== "").length;
    for (const post of found) {
      const job = channel === "Remoteit" ? fromRemoteit(post) : fromRemotejobss(post);
      if (job) jobs.push(job);
    }
  }
  if (messageCount === 0 || datedCount === 0) throw new Error("Telegram changed its page format");
  return jobs;
}
