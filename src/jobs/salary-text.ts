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

const SIGN_PREFIXES: Record<string, string> = {
  A$: "AUD",
};
const CODE = `(?:${CURRENCY_CODES.join("|")})`;
const SIGN = `[${Object.keys(CURRENCY_SIGNS).join("")}]`;
const SIGN_PREFIX = Object.keys(SIGN_PREFIXES)
  .map((sign) => `\\b${sign.replace("$", "\\$")}`)
  .join("|");
// A sign may stand alone or follow its code ("CAD $65,600"); a code may stand alone.
const PREFIX = `(?:${SIGN_PREFIX}|(?:\\b${CODE}\\b\\s*)?${SIGN}|\\b${CODE}\\b)`;
const POSTFIX = `(?:\\b${CODE}\\b|${SIGN})`;
const AMOUNT =
  "(?<![\\p{L}\\d.,])(?:\\d{1,3}(?:,\\d{3})+|\\d{1,3}(?:\\.\\d{3})+|\\d{1,3}(?:['’]\\d{3})+|\\d+)(?:\\.\\d+)?(?:[kK](?![\\p{L}]))?(?![\\p{L}\\d]|[.,]\\d)";
const SEPARATOR = "(?:-|–|—|−|\\bto\\b|\\band\\b)";

const RANGE = new RegExp(
  `(?<pre1>${PREFIX})?\\s*(?<n1>${AMOUNT})\\s*(?<post1>${POSTFIX})?\\s*${SEPARATOR}\\s*` +
    `(?<pre2>${PREFIX})?\\s*(?<n2>${AMOUNT})(?<post2>\\s*${POSTFIX})?`,
  "gdi",
);
const ONE_SIDED = new RegExp(
  `(?<op>\\b(?:from|up\\s+to)\\s+)?(?<pre>${PREFIX})?\\s*(?<n>${AMOUNT})\\s*(?<plus>\\+)?(?<post>\\s*${POSTFIX})?`,
  "gdi",
);
const PAY_LABEL =
  /\b(?:salar(?:y|ies)|pay|compensation|wages?|rate|income|earnings?|ote)\b(?:\s+(?:range|is))?\s*[:=-]?\s*$/i;

const PERIODS: [string, RegExp][] = [
  ["hourly", /\b(?:per\s+hour|an\s+hour|hourly)\b|\/\s*(?:hour|hr)\b/i],
  ["daily", /\b(?:per\s+day|a\s+day|daily)\b|\/\s*day\b/i],
  ["weekly", /\b(?:per\s+week|a\s+week|weekly)\b|\/\s*(?:week|wk)\b/i],
  ["monthly", /\b(?:per\s+month|a\s+month|monthly)\b|\/\s*(?:month|mo)\b/i],
];

type OpenPayRange = {
  min: number | null;
  max: number | null;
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
  for (const value of [groups.pre1, groups.post1, groups.pre2, groups.post2]) {
    if (!value) continue;
    for (const [sign, code] of Object.entries(SIGN_PREFIXES)) {
      if (value.includes(sign)) return code;
    }
    for (const [sign, code] of Object.entries(CURRENCY_SIGNS)) {
      if (value.includes(sign)) return code;
    }
  }
  return undefined;
}

function amountOf(token: string | undefined): number | undefined {
  if (!token) return undefined;
  const hasK = /[kK]$/.test(token);
  let value = token.replace(/[kK]$/, "");
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(value)) value = value.replace(/,/g, "");
  else if (/^\d{1,3}(?:\.\d{3})+$/.test(value)) value = value.replace(/\./g, "");
  else if (/^\d{1,3}(?:['’]\d{3})+$/.test(value)) value = value.replace(/['’]/g, "");
  const number = Number(value);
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
function salaryFromTextEnglish(text: string): Job["salary"] {
  const normalized = normalize(text);
  if (normalized === "") return null;

  const matches = [...normalized.matchAll(RANGE)];
  const found: { start: number; item: OpenPayRange }[] = [];
  for (const [index, match] of matches.entries()) {
    const groups = match.groups ?? {};
    const start = match.index ?? 0;
    const end = start + match[0].length;
    if (isRejectedSuffix(normalized, end)) continue;

    const currency = currencyOf(groups);
    if (!currency) continue;
    let min = amountOf(groups.n1);
    const max = amountOf(groups.n2);
    if (min === undefined || max === undefined) continue;

    const previous = matches[index - 1];
    const next = matches[index + 1];
    const previousEnd = previous ? (previous.index ?? 0) + previous[0].length : 0;
    const nextStart = next?.index ?? normalized.length;
    const hasK1 = /[kK]$/.test(groups.n1 ?? "");
    const hasK2 = /[kK]$/.test(groups.n2 ?? "");
    const hasK = hasK1 || hasK2;
    if (!hasK1 && hasK2 && min * 1000 < max) min *= 1000;
    if (min > max) continue;
    const period = rangePeriod(normalized, start, end, previousEnd, nextStart);
    if (min < 1000 && max < 1000 && !hasK && period === "annual") continue;

    found.push({ start, item: { min, max, currency, period } });
  }

  const rangeSpans = matches.map((match) => {
    const start = match.index ?? 0;
    return [start, start + match[0].length] as const;
  });
  const singles = found.length === 0 ? [...normalized.matchAll(ONE_SIDED)] : [];
  for (const [index, match] of singles.entries()) {
    const groups = match.groups ?? {};
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const op = groups.op ?? "";
    const upTo = /^up/i.test(op);
    if (!op && !groups.plus) continue;
    if (rangeSpans.some(([from, to]) => start < to && end > from)) continue;
    if (isRejectedSuffix(normalized, end)) continue;

    const currency = currencyOf({ pre1: groups.pre, post1: groups.post });
    if (!currency) continue;
    const amount = amountOf(groups.n);
    if (amount === undefined) continue;
    const before = normalized.slice(Math.max(0, start - 60), start);
    if (!PAY_LABEL.test(before)) continue;

    const previous = singles[index - 1];
    const next = singles[index + 1];
    const previousEnd = previous ? (previous.index ?? 0) + previous[0].length : 0;
    const nextStart = next?.index ?? normalized.length;
    const hasK = /[kK]$/.test(groups.n ?? "");
    const period = rangePeriod(normalized, start, end, previousEnd, nextStart);
    if (amount < 1000 && !hasK && period === "annual") continue;

    const item: OpenPayRange = upTo
      ? { min: null, max: amount, currency, period }
      : { min: amount, max: null, currency, period };
    found.push({ start, item });
  }

  found.sort((left, right) => left.start - right.start);
  const items = found.map((entry) => entry.item);
  const first = items[0];
  if (!first) return null;
  if (items.length === 1) return first;

  const shared = items.every(
    (item) => item.currency === first.currency && item.period === first.period,
  );
  if (!shared) return first;
  let min: number | null = null;
  let max: number | null = null;
  for (const item of items) {
    if (item.min === null) {
      min = null;
      break;
    }
    min = min === null ? item.min : Math.min(min, item.min);
  }
  for (const item of items) {
    if (item.max === null) {
      max = null;
      break;
    }
    max = max === null ? item.max : Math.max(max, item.max);
  }
  return { min, max, currency: first.currency, period: first.period };
}

const RU_CURRENCY = String.raw`(?<![\p{L}])(?:RUB|USD|EUR|KGS|KZT|UZS|BYN|руб\p{L}*\.?|тенге|сом(?:ов|а)?|сум(?:ов|а)?|евро|доллар(?:ов|а)?|р\.)(?![\p{L}])|₽|\$|€|₸`;
const RU_MULTIPLIER = String.raw`(?:тыс\p{L}*\.?|млн\.?|т\.?\s*р\.?|[кk])`;
const RU_NUMBER = String.raw`(?:\d{1,3}(?:[ \u00a0.,]\d{3})+(?!\d)|\d+(?:[.,]\d{1,2}(?!\d))?)`;

const RU_PAY = new RegExp(
  String.raw`(?:(?<op>от|до)(?![\p{L}])\s+)?` +
    String.raw`(?:(?<pre1>${RU_CURRENCY})\s*)?` +
    String.raw`(?<![\p{L}\p{N}])(?<n1>${RU_NUMBER})(?:\s*(?<mul1>${RU_MULTIPLIER}))?(?![\p{L}\p{N}])` +
    String.raw`(?:\s*(?<post1>${RU_CURRENCY}))?` +
    String.raw`(?:\s*(?:[-–—−]|\/(?=\s*${RU_NUMBER}\s*(?:${RU_MULTIPLIER}\s*)?(?:${RU_CURRENCY}))|(?<![\p{L}])до(?![\p{L}]))\s*` +
    String.raw`(?:(?<pre2>${RU_CURRENCY})\s*)?` +
    String.raw`(?<![\p{L}\p{N}])(?<n2>${RU_NUMBER})(?:\s*(?<mul2>${RU_MULTIPLIER}))?(?![\p{L}\p{N}])` +
    String.raw`(?:\s*(?<post2>${RU_CURRENCY}))?)?`,
  "giu",
);

const RU_PERIODS: [string, RegExp][] = [
  [
    "hourly",
    /в\s+час|за\s+час|\/\s*час|(?<![\p{L}])hourly|per\s+hour|an\s+hour|\/\s*(?:hour|hr)/iu,
  ],
  ["daily", /в\s+день|за\s+день|\/\s*день|(?<![\p{L}])daily|per\s+day|a\s+day|\/\s*day/iu],
  [
    "weekly",
    /в\s+неделю|за\s+неделю|\/\s*недел|(?<![\p{L}])weekly|per\s+week|a\s+week|\/\s*(?:week|wk)/iu,
  ],
  [
    "monthly",
    /в\s+месяц|за\s+месяц|\/\s*мес|(?<![\p{L}])месяц\p{L}*|(?<![\p{L}])monthly|per\s+month|a\s+month|\/\s*(?:month|mo)(?![\p{L}])/iu,
  ],
  [
    "annual",
    /в\s+год|за\s+год|\/\s*год|(?<![\p{L}])год\p{L}*|(?<![\p{L}])annual|per\s+year|a\s+year|yearly|\/\s*(?:year|yr)/iu,
  ],
];

/** Money named right before the amount that is not the pay itself. */
const NOT_PAY =
  /(?<![\p{L}])(?:бонус|преми|компенсиру|спорт|обучени|реферал|порекоменд|привед|стоит|стоимост|скидк|выручк|оборот|инвестиц)[^.;+]*$/iu;

/** Below this a bare number after "Зарплата:" is years or people, not money. */
const SMALLEST_BARE_PAY = 1000;

const SALARY_LINE = /^\s*[^\p{L}\p{N}]*\s*(?:Зарплата|ЗП|Оплата|Доход|Вилка)\s*:/iu;

function isRussianPost(text: string): boolean {
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return false;
  const cyrillic = text.match(/\p{Script=Cyrillic}/gu) ?? [];
  return cyrillic.length / letters.length >= 0.3;
}

function ruCurrency(token: string | undefined): string | undefined {
  if (!token) return undefined;
  const value = token.trim().toLowerCase();
  if (value.includes("₽") || value.includes("руб") || value === "р." || value.includes("rub")) {
    return "RUB";
  }
  if (value.includes("$") || value.includes("usd") || value.startsWith("доллар")) return "USD";
  if (value.includes("€") || value.includes("eur") || value.startsWith("евро")) return "EUR";
  if (value.includes("₸") || value.includes("kzt") || value.startsWith("тенге")) return "KZT";
  if (value.includes("kgs") || value.startsWith("сом")) return "KGS";
  if (value.includes("uzs") || value.startsWith("сум")) return "UZS";
  if (value.includes("byn")) return "BYN";
  return undefined;
}

function ruNumber(token: string | undefined): number {
  const digits = (token ?? "").replace(/[\s\u00a0]|[.,](?=\d{3})/g, "");
  return Number(digits.replace(",", "."));
}

function ruScale(multiplier: string | undefined): number {
  if (!multiplier) return 1;
  return /^млн/iu.test(multiplier) ? 1_000_000 : 1000;
}

function ruPeriodOf(text: string): string | undefined {
  for (const [period, pattern] of RU_PERIODS) {
    if (pattern.test(text)) return period;
  }
  return undefined;
}

function salaryFromTextRussian(text: string, defaultCurrency: string): Job["salary"] {
  const items: OpenPayRange[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/#[\p{L}\p{N}_+-]+/gu, (tag) => " ".repeat(tag.length));
    if (line.trim() === "") continue;
    const salaryLine = SALARY_LINE.test(line);
    RU_PAY.lastIndex = 0;
    const matches = [...line.matchAll(RU_PAY)];
    for (const [index, match] of matches.entries()) {
      const groups = match.groups ?? {};
      const start = match.index ?? 0;
      const end = start + match[0].length;
      const named =
        ruCurrency(groups.pre1) ??
        ruCurrency(groups.post1) ??
        ruCurrency(groups.pre2) ??
        ruCurrency(groups.post2);
      const currency = named ?? (salaryLine ? defaultCurrency : undefined);
      if (!currency) continue;
      if (NOT_PAY.test(line.slice(0, start))) continue;

      const nextStart = matches[index + 1]?.index ?? line.length;
      const after = line.slice(end, Math.min(nextStart, end + 50));
      const statedPeriod = ruPeriodOf(after);

      const first = ruNumber(groups.n1) * ruScale(groups.mul1 ?? groups.mul2);
      if (!Number.isFinite(first)) continue;

      const perShift = statedPeriod === "hourly" || statedPeriod === "daily";
      if (!named && !perShift && first < SMALLEST_BARE_PAY) continue;

      const op = groups.op?.toLowerCase();
      let min: number | null;
      let max: number | null;
      if (groups.n2 !== undefined) {
        const second = ruNumber(groups.n2) * ruScale(groups.mul2 ?? groups.mul1);
        if (!Number.isFinite(second)) continue;
        min = first;
        max = second;
      } else if (op === "от") {
        min = first;
        max = null;
      } else if (op === "до") {
        min = null;
        max = first;
      } else {
        min = first;
        max = first;
      }

      items.push({ min, max, currency, period: statedPeriod ?? "monthly" });
    }
  }

  const first = items[0];
  if (!first) return null;
  const selected = items.filter(
    (item) => item.period === first.period && item.currency === first.currency,
  );
  let min: number | null = null;
  let max: number | null = null;
  for (const item of selected) {
    if (item.min !== null) min = min === null ? item.min : Math.min(min, item.min);
  }
  for (const item of selected) {
    if (item.max === null) {
      max = null;
      break;
    }
    max = max === null ? item.max : Math.max(max, item.max);
  }
  if (selected.some((item) => item.min === null)) min = null;
  if (selected.some((item) => item.max === null)) max = null;
  return { min, max, currency: first.currency, period: first.period };
}

export function salaryFromText(
  text: string,
  options?: { defaultCurrency?: string },
): Job["salary"] {
  // Some channels put a zero-width joiner after the dash and the slash.
  const clean = text.replace(/[\u200b-\u200d\u2060\ufeff]/g, "");
  if (isRussianPost(clean)) return salaryFromTextRussian(clean, options?.defaultCurrency ?? "RUB");
  return salaryFromTextEnglish(clean);
}
