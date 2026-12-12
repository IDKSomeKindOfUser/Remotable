import type { Job, JobLocation } from "@/jobs/job";
import { countryName } from "./countries";

export const SOURCE_LABELS: Record<Job["source"], string> = {
  himalayas: "Himalayas",
  wwr: "We Work Remotely",
  hn: "Hacker News",
};

const CURRENCY_SYMBOLS: Record<string, string> = { USD: "$", EUR: "€", GBP: "£" };

const PERIOD_LABELS: Record<string, string> = {
  annual: "year",
  monthly: "month",
  weekly: "week",
  daily: "day",
  hourly: "hour",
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

export function locationText(location: JobLocation): string {
  if (location.kind === "worldwide") return "Worldwide";
  if (location.kind === "unknown" || location.countries.length === 0) return "Location not stated";
  if (location.countries.length === 1) {
    const [code] = location.countries;
    return countryName(code) ?? code;
  }
  return `${location.countries.length} countries`;
}

function amount(value: number): string {
  return value >= 1000 ? `${Math.round(value / 1000)}k` : String(value);
}

/** "$50k–70k / year", or nothing when the source gave no numbers. */
export function salaryText(salary: Job["salary"]): string | null {
  if (salary === null) return null;

  const { min, max, currency, period } = salary;
  if (min === null && max === null) return null;

  const symbol = CURRENCY_SYMBOLS[currency] ?? `${currency} `;
  let range: string;
  if (min !== null && max !== null) range = `${symbol}${amount(min)}–${symbol}${amount(max)}`;
  else if (min !== null) range = `from ${symbol}${amount(min)}`;
  else range = `up to ${symbol}${amount(max as number)}`;

  return `${range} / ${PERIOD_LABELS[period] ?? period}`;
}

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** "today", "yesterday", "3 days ago" — in whole days against the render time. */
export function postedText(publishedAt: Date, now = new Date()): string {
  const days = Math.round((now.getTime() - publishedAt.getTime()) / 86_400_000);
  return RELATIVE.format(-days, "day");
}
