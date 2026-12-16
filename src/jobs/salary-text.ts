import type { Job } from "./job";

const CURRENCY_CODES = [
  "AED",
  "AUD",
  "BGN",
  "BRL",
  "CAD",
  "CHF",
  "CNY",
  "CZK",
  "DKK",
  "EUR",
  "GBP",
  "HKD",
  "HUF",
  "ILS",
  "INR",
  "JPY",
  "KRW",
  "MXN",
  "NOK",
  "NZD",
  "PLN",
  "RON",
  "SEK",
  "SGD",
  "TRY",
  "USD",
  "ZAR",
];
const CURRENCY_SIGNS: Record<string, string> = {
  $: "USD",
  "€": "EUR",
  "£": "GBP",
  "¥": "JPY",
  "₹": "INR",
  "₩": "KRW",
  "₪": "ILS",
  "₺": "TRY",
};

const CODE = `(?:${CURRENCY_CODES.join("|")})`;
const SIGN = `[${Object.keys(CURRENCY_SIGNS).join("")}]`;
// A sign may stand alone or follow its code ("CAD $65,600"); a code may stand alone.
const PREFIX = `(?:(?:\\b${CODE}\\b\\s*)?${SIGN}|\\b${CODE}\\b)`;
const POSTFIX = `\\b${CODE}\\b`;
const AMOUNT =
  "(?<![\\p{L}\\d.,])(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?(?:[kK](?![\\p{L}]))?(?![\\p{L}\\d]|[.,]\\d)";
const SEPARATOR = "(?:-|–|—|−|\\bto\\b|\\band\\b)";

const RANGE = new RegExp(
  `(?<pre1>${PREFIX})?\\s*(?<n1>${AMOUNT})\\s*(?<post1>${POSTFIX})?\\s*${SEPARATOR}\\s*` +
    `(?<pre2>${PREFIX})?\\s*(?<n2>${AMOUNT})(?<post2>\\s*${POSTFIX})?`,
  "gdi",
);

const PERIODS: [string, RegExp][] = [
  ["hourly", /\b(?:per\s+hour|an\s+hour|hourly)\b|\/\s*(?:hour|hr)\b/i],
  ["daily", /\b(?:per\s+day|a\s+day|daily)\b|\/\s*day\b/i],
  ["weekly", /\b(?:per\s+week|a\s+week|weekly)\b|\/\s*(?:week|wk)\b/i],
  ["monthly", /\b(?:per\s+month|a\s+month|monthly)\b|\/\s*(?:month|mo)\b/i],
];

type PayRange = {
  min: number;
  max: number;
  currency: string;
  period: string;
};

function normalize(text: string): string {
  return text
    .replace(/\u00c2/g, "")
    .replace(/[\s\u00a0]+/g, " ")
    .trim();
}

function codeIn(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = new RegExp(`\\b(${CODE})\\b`, "i").exec(value);
  return match?.[1]?.toUpperCase();
}

function currencyOf(groups: Record<string, string | undefined>): string | undefined {
  for (const value of [groups.pre1, groups.post1, groups.pre2, groups.post2]) {
    const code = codeIn(value);
    if (code) return code;
  }
  for (const value of [groups.pre1, groups.pre2]) {
    if (!value) continue;
    for (const [sign, code] of Object.entries(CURRENCY_SIGNS)) {
      if (value.includes(sign)) return code;
    }
  }
  return undefined;
}

function amountOf(token: string | undefined): number | undefined {
  if (!token) return undefined;
  const hasK = /[kK]$/.test(token);
  const number = Number(token.replace(/,/g, "").replace(/[kK]$/, ""));
  if (!Number.isFinite(number)) return undefined;
  return hasK ? number * 1000 : number;
}

function periodOf(context: string): string | undefined {
  for (const [period, pattern] of PERIODS) {
    if (pattern.test(context)) return period;
  }
  return undefined;
}

function rangePeriod(
  text: string,
  start: number,
  end: number,
  previousEnd: number,
  nextStart: number,
): string {
  const after = text.slice(end, Math.min(end + 50, nextStart));
  const before = text.slice(Math.max(0, start - 30, previousEnd), start);
  return periodOf(after) ?? periodOf(before) ?? "annual";
}

function isRejectedSuffix(text: string, end: number): boolean {
  return /^\s*(?:million|billion|m\b|b\b)/i.test(text.slice(end, end + 20));
}

/** Pay range stated in a description, or null when the text names no salary. */
export function salaryFromText(text: string): Job["salary"] {
  const normalized = normalize(text);
  if (normalized === "") return null;

  const matches = [...normalized.matchAll(RANGE)];
  const ranges: PayRange[] = [];
  for (const [index, match] of matches.entries()) {
    const groups = match.groups ?? {};
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (isRejectedSuffix(normalized, end)) continue;

    const currency = currencyOf(groups);
    if (!currency) continue;
    const min = amountOf(groups.n1);
    const max = amountOf(groups.n2);
    if (min === undefined || max === undefined) continue;

    const previous = matches[index - 1];
    const next = matches[index + 1];
    const previousEnd = previous ? (previous.index ?? 0) + previous[0].length : 0;
    const nextStart = next?.index ?? normalized.length;
    const hasK = /[kK]$/.test(groups.n1 ?? "") || /[kK]$/.test(groups.n2 ?? "");
    const period = rangePeriod(normalized, start, end, previousEnd, nextStart);
    if (min < 1000 && max < 1000 && !hasK && period === "annual") continue;

    ranges.push({ min, max, currency, period });
  }

  const first = ranges[0];
  if (!first) return null;
  if (ranges.length === 1) return first;

  const shared = ranges.every(
    (range) => range.currency === first.currency && range.period === first.period,
  );
  if (!shared) return first;
  return {
    min: Math.min(...ranges.map((range) => range.min)),
    max: Math.max(...ranges.map((range) => range.max)),
    currency: first.currency,
    period: first.period,
  };
}
