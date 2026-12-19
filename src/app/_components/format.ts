import { type Lang, pluralRu } from "@/i18n/messages";
import type { Job, JobLocation, WorkFormat } from "@/jobs/job";
import { countryName } from "./countries";

export const SOURCE_LABELS: Record<Job["source"], string> = {
  himalayas: "Himalayas",
  wwr: "We Work Remotely",
  hn: "Hacker News",
  remoteok: "Remote OK",
  company: "Company site",
  arbeitnow: "Arbeitnow",
  aidevjobs: "AI Dev Jobs",
  level: "Level",
  aijobs: "Artificial Intelligence Jobs",
  telegram: "Telegram",
};

/** Home page of every job board, for the credit the boards ask for. Company sites and Telegram have none. */
export const SOURCE_HOMES: Record<Job["source"], string | null> = {
  himalayas: "https://himalayas.app",
  wwr: "https://weworkremotely.com",
  hn: "https://news.ycombinator.com",
  remoteok: "https://remoteok.com",
  company: null,
  arbeitnow: "https://www.arbeitnow.com",
  aidevjobs: "https://aidevboard.com",
  level: "https://jobsbylevel.com",
  aijobs: "https://artificialintelligencejobs.co",
  telegram: null,
};

const CURRENCY_SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£" };

const PERIOD_LABELS: Record<string, string> = {
  annual: "year",
  monthly: "month",
  weekly: "week",
  daily: "day",
  hourly: "hour",
};

const PERIOD_LABELS_RU: Record<string, string> = {
  annual: "год",
  monthly: "месяц",
  weekly: "неделя",
  daily: "день",
  hourly: "час",
};

/** The first letter of a company name, used on the 52px mark. */
export function companyInitial(company: string): string {
  const trimmed = company.trim();
  return trimmed === "" ? "?" : trimmed.charAt(0).toUpperCase();
}

/** A company always keeps the same cover tone: (sum of char codes) % 6 + 1. */
export function toneClass(company: string): string {
  let sum = 0;
  for (const char of company) sum += char.codePointAt(0) ?? 0;
  return `tone-${(sum % 6) + 1}`;
}

export function locationText(location: JobLocation, lang: Lang = "en"): string {
  if (lang === "ru") {
    if (location.kind === "worldwide") return "Весь мир";
    if (location.kind === "unknown" || location.countries.length === 0) return "Место не указано";
    if (location.countries.length === 1) {
      const [code] = location.countries;
      if (code !== undefined) return countryName(code, "ru") ?? code;
    }
    const count = location.countries.length;
    return `${count} ${pluralRu(count, "страна", "страны", "стран")}`;
  }

  if (location.kind === "worldwide") return "Worldwide";
  if (location.kind === "unknown" || location.countries.length === 0) return "Location not stated";
  if (location.countries.length === 1) {
    const [code] = location.countries;
    if (code !== undefined) return countryName(code) ?? code;
  }
  return `${location.countries.length} countries`;
}

const WORK_FORMAT_LABELS: Record<Lang, Record<WorkFormat, string>> = {
  en: {
    remote: "Remote",
    hybrid: "Hybrid",
    office: "Office",
    unknown: "Work format not stated",
  },
  ru: {
    remote: "Удалённо",
    hybrid: "Гибрид",
    office: "Офис",
    unknown: "Формат не указан",
  },
};

/** "Office · Bishkek" for on-site and hybrid jobs; remote and unknown formats ignore the city. */
export function workFormatText(
  format: WorkFormat,
  city: string | undefined,
  lang: Lang = "en",
): string {
  const label = WORK_FORMAT_LABELS[lang][format];
  if (format !== "office" && format !== "hybrid") return label;
  const place = city?.trim() ?? "";
  return place === "" ? label : `${label} · ${place}`;
}

function amount(value: number): string {
  return value >= 1000 ? `${Math.round(value / 1000)}k` : String(value);
}

/** "$50k–70k / year", or nothing when the source gave no numbers. */
export function salaryText(salary: Job["salary"], lang: Lang = "en"): string | null {
  if (salary === null) return null;

  const { min, max, currency, period } = salary;
  if (min === null && max === null) return null;

  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  let range: string;
  if (min !== null && max !== null) range = `${symbol}${amount(min)}–${amount(max)}`;
  else if (min !== null) range = `${lang === "ru" ? "от" : "from"} ${symbol}${amount(min)}`;
  else range = `${lang === "ru" ? "до" : "up to"} ${symbol}${amount(max as number)}`;

  const label = lang === "ru" ? PERIOD_LABELS_RU[period] : PERIOD_LABELS[period];
  return `${range} / ${label ?? period}`;
}

const RELATIVE: Record<Lang, Intl.RelativeTimeFormat> = {
  en: new Intl.RelativeTimeFormat("en", { numeric: "auto" }),
  ru: new Intl.RelativeTimeFormat("ru", { numeric: "auto" }),
};

/** "today", "yesterday", "3 days ago" — in whole days against the render time. */
export function postedText(publishedAt: Date, lang: Lang = "en", now = new Date()): string {
  const days = Math.round((now.getTime() - publishedAt.getTime()) / 86_400_000);
  return RELATIVE[lang].format(-days, "day");
}
