import { countries } from "countries-list";
import type { JobLocation, WorkFormat } from "@/jobs/job";
import {
  CIS_COUNTRIES,
  countriesIn,
  findCity,
  isCityName,
  russianCountriesIn,
} from "@/jobs/places";
import { isTechTitle } from "@/jobs/tech-title";

export type ChannelPostParts = {
  title: string;
  company: string;
  workFormat: WorkFormat;
  city: string | null;
  location: JobLocation;
};

const REMOTE_WORD =
  /удал[её]нн?о|удал[её]нк\p{L}*|удал[её]нн\p{L}*|дистанционн\p{L}*|(?<![A-Za-z])remote(?![A-Za-z])/iu;
const HYBRID_WORD = /гибрид\p{L}*|(?<![A-Za-z])hybrid(?![A-Za-z])/iu;
const OFFICE_WORD =
  /офис\p{L}*|(?<![A-Za-z])office(?![A-Za-z])|(?<![A-Za-z])on-?site(?![A-Za-z])/iu;

const LOCATION_LABEL =
  /^(?:Местоположение|Локация|Город|Формат\s+работы|Формат|Location|Arrangement)\s*:/iu;
const WORLDWIDE =
  /из\s+любой\s+точки\s+мира|любая\s+страна|без\s+привязки\s+к\s+локации|(?<![A-Za-z])worldwide(?![A-Za-z])|(?<![A-Za-z])anywhere(?![A-Za-z])/iu;
const EXCLUSION_MARKER =
  /(?<![\p{L}])(?:кроме|вне|не\s+из|не\s+(?=(?:РФ|РБ|Росси|Беларус|Белорусс|Украин|Казах|Кыргыз|Киргиз|Узбек|Армен|Груз|Серб|Кипр|Турц|ОАЭ|Польш|СНГ|Европ)))/iu;
const LEGAL_FORM = /(?<![\p{L}])(?:Группа\s+компаний|ТОО|ООО|АО|ЗАО|ПАО|ИП)(?![\p{L}])/iu;

function stripLeadingDecoration(text: string): string {
  return text.replace(/^[^\p{L}\p{N}«"(]+/u, "").trim();
}

function isDecorationOnly(line: string): boolean {
  const trimmed = line.trim();
  return trimmed === "" || /^[^\p{L}\p{N}]+$/u.test(trimmed);
}

function isHashtagOnly(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed === "") return false;
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (!tokens.some((token) => token.includes("#"))) return false;
  return tokens.every((token) => token.includes("#") || /^[^\p{L}\p{N}]+$/u.test(token));
}

function isNewVacancyLine(line: string): boolean {
  const stripped = stripLeadingDecoration(line.trim());
  return /^Новая\s+вакансия[!.]*$/iu.test(stripped);
}

function isMeaningfulLine(line: string): boolean {
  const trimmed = line.trim();
  if (isDecorationOnly(trimmed) || isHashtagOnly(trimmed) || isNewVacancyLine(trimmed)) {
    return false;
  }
  return true;
}

function stripTitlePrefixes(text: string): { text: string; requiresQuotesAreTitle: boolean } {
  let current = text;
  let requiresQuotesAreTitle = false;
  let changed = true;
  while (changed) {
    changed = false;
    const required = /^Требуется(?![\p{L}])\s*:?\s*/iu.exec(current);
    if (required) {
      current = current.slice(required[0].length);
      requiresQuotesAreTitle = true;
      changed = true;
      continue;
    }
    const other =
      /^(?:Вакансия(?![\p{L}])\s*:?\s*|Looking\s+for\s*:\s*|Position\s*:\s*|Title\s*:\s*)/iu.exec(
        current,
      );
    if (other) {
      current = current.slice(other[0].length);
      changed = true;
    }
  }
  return { text: current.trim(), requiresQuotesAreTitle };
}

function splitCompanyPhrase(line: string): { company: string; rest: string } | null {
  const stripped = stripLeadingDecoration(line.trim());
  const match = /^(.{1,80}?)\s+(?:ищ(?:ет|ут)|в\s+поисках)(?:\s+(.*))?$/iu.exec(stripped);
  if (!match) return null;
  const rawCompany = (match[1] ?? "").trim();
  const rest = (match[2] ?? "").trim();
  const quoted = /^(?:Компания|Company)\s*[«"](.+?)[»"]$/iu.exec(rawCompany);
  let company = quoted?.[1]?.trim() ?? "";
  if (company === "") {
    company = rawCompany.replace(/^(?:Компания|Company)\s+/iu, "").trim();
  }
  return company === "" ? null : { company, rest };
}

function findCompanyLabel(lines: string[]): string | null {
  for (const line of lines) {
    const stripped = stripLeadingDecoration(line.trim());
    const match = /^(?:Компания|Company)\s*:\s*(.+)$/iu.exec(stripped);
    if (!match?.[1]) continue;
    const value = match[1]
      .trim()
      .replace(/^[«"](.+)[»"]$/u, "$1")
      .trim();
    if (value !== "") return value;
  }
  return null;
}

function findPhraseCompany(lines: string[]): string | null {
  for (const line of lines) {
    const direct = splitCompanyPhrase(line);
    if (direct !== null) return direct.company;
  }
  return null;
}

function quotesIn(text: string): string[] {
  return [...text.matchAll(/«([^»]+)»/gu)].map((match) => (match[1] ?? "").trim()).filter(Boolean);
}

function stripTrailingCity(text: string): string {
  const match = /,\s*([^,]+)$/u.exec(text);
  if (match?.[1] && isCityName(match[1])) return text.slice(0, match.index).trim();
  return text;
}

function cutTitle(rawTitle: string): string {
  let text = rawTitle;
  text = text.replace(/\s*\(([^()]*)\)/gu, (whole: string, inner: string) =>
    /\d/u.test(inner) || findCity(inner) !== null ? "" : whole,
  );

  const bullet = /\s+[•|]\s+/u.exec(text);
  if (bullet) text = text.slice(0, bullet.index);
  const inPlace = /\s+в\s+(?=\p{Lu})/u.exec(text);
  if (inPlace) text = text.slice(0, inPlace.index);

  const digitSeparator = /(?:,|["«])\s*(?=\d)/u;
  let digitMatch = digitSeparator.exec(text);
  while (digitMatch && digitMatch.index === 0) {
    const next = new RegExp(digitSeparator.source, "gu");
    next.lastIndex = digitMatch.index + 1;
    digitMatch = next.exec(text);
  }
  if (digitMatch) text = text.slice(0, digitMatch.index);

  const removed = /(?:,\s*удал\p{L}*|\s+удал[её]н\p{L}*)/iu.exec(text);
  if (removed) text = text.slice(0, removed.index);

  const salary = /(?:\s*,\s*(?:от|до)(?![\p{L}])|\s+(?:от|до)(?![\p{L}])\s+(?=\d))/iu.exec(text);
  if (salary) text = text.slice(0, salary.index);

  text = stripTrailingCity(text).trim();
  if (/^«[^»]+»$/u.test(text)) {
    text = text.slice(1, -1).trim();
  } else {
    const lead = /^«([^»]+)»/u.exec(text);
    if (lead) text = `${lead[1] ?? ""}${text.slice(lead[0].length)}`.trim();
  }
  if (/^"[^"]+"$/u.test(text)) text = text.slice(1, -1).trim();
  return text.replace(/\s+/g, " ").trim();
}

function hasAnyFormatWord(text: string): boolean {
  return REMOTE_WORD.test(text) || HYBRID_WORD.test(text) || OFFICE_WORD.test(text);
}

/** Remote work that is refused, and remote things that are not a work format. */
const NOT_REMOTE_WORK =
  /(?<!\p{L})(?:не|без|нет)\s+(?:полной\s+)?удал[её]н\p{L}*|удал[её]нк\p{L}*\s+нет(?!\p{L})|удал[её]нно\s+не(?!\p{L})|удал[её]нн(?:ых|ым|ыми|ого|ому)\s+(?:сервер|рабоч|пользовател|офис|доступ|подключ)\p{L}*|(?<![A-Za-z])(?:no|not)\s+remote(?![A-Za-z])|(?<![A-Za-z])remote\s+(?:teams|servers?|access|desktop)(?![A-Za-z])/giu;

function workFormatFromText(whole: string): WorkFormat {
  const text = whole.replace(NOT_REMOTE_WORK, " ");
  if (REMOTE_WORD.test(text)) return "remote";
  if (HYBRID_WORD.test(text)) return "hybrid";
  if (OFFICE_WORD.test(text)) return "office";
  return "unknown";
}

function hasCis(text: string): boolean {
  return /(?<![\p{L}])СНГ(?![\p{L}])/iu.test(text);
}

function hasEurope(text: string): boolean {
  return (
    /(?<![\p{L}])Европ(?:а|е|ы|у|ой)(?![\p{L}])/iu.test(text) ||
    /(?<![A-Za-z])Europe(?![A-Za-z])/i.test(text)
  );
}

function countriesInText(text: string): string[] {
  return [...new Set([...russianCountriesIn(text), ...countriesIn(text)])];
}

function extractLocation(locationLines: string[]): JobLocation {
  let worldwide = false;
  const codes = new Set<string>();
  const excludedCodes = new Set<string>();

  for (const rawLine of locationLines) {
    let line = rawLine;
    line = line.replace(/(?<![\p{L}])ТК\s*РФ(?![\p{L}])/giu, " ");
    line = line.replace(/(?<![\p{L}])(?:ИП|СМЗ)(?![\p{L}])/giu, " ");
    line = line.replace(/(?<![\p{L}])по\s+МСК(?![\p{L}])/giu, " ");
    line = line.replace(/(?<![\p{L}])МСК(?![\p{L}])/giu, " ");
    if (line.trim() === "") continue;
    if (/(?<![\p{L}])не\s+указано(?![\p{L}])/iu.test(line)) continue;
    if (WORLDWIDE.test(line)) worldwide = true;

    const exclusion = EXCLUSION_MARKER.exec(line);
    if (exclusion) {
      const segment = line.slice(exclusion.index + exclusion[0].length);
      const excluded = countriesInText(segment);
      if (excluded.length > 0) {
        for (const code of excluded) excludedCodes.add(code);
        const region = hasCis(line)
          ? CIS_COUNTRIES
          : hasEurope(line)
            ? countriesIn("Europe")
            : null;
        const base = region ?? Object.keys(countries);
        for (const code of base) {
          if (!excluded.includes(code)) codes.add(code);
        }
        continue;
      }
    }

    for (const code of countriesInText(line)) codes.add(code);
    if (hasCis(line)) {
      for (const code of CIS_COUNTRIES) codes.add(code);
    }
    if (hasEurope(line)) {
      for (const code of countriesIn("Europe")) codes.add(code);
    }
    const city = findCity(line);
    if (city) codes.add(city.country);
  }

  if (worldwide && excludedCodes.size === 0) return { kind: "worldwide" };
  if (worldwide) for (const code of Object.keys(countries)) codes.add(code);
  for (const code of excludedCodes) codes.delete(code);
  if (codes.size > 0) return { kind: "countries", countries: [...codes].sort() };
  return { kind: "unknown" };
}

export function parseChannelPost(text: string): ChannelPostParts | null {
  const lines = text.split(/\r?\n/);
  const meaningful = lines
    .map((line, index) => ({ line, index }))
    .filter((entry) => isMeaningfulLine(entry.line));
  const first = meaningful[0];
  if (!first) return null;
  const second = meaningful[1];

  const firstLooksTech = isTechTitle(stripLeadingDecoration(first.line.trim()));
  const secondLooksTech =
    second !== undefined && isTechTitle(stripLeadingDecoration(second.line.trim()));
  const labeledTitle = meaningful.find((entry) =>
    /^(?:Title|Position)\s*:\s*\S/iu.test(stripLeadingDecoration(entry.line.trim())),
  );
  const useJobPython = !firstLooksTech && secondLooksTech;
  const titleEntry = labeledTitle ?? (useJobPython && second ? second : first);
  const jobPythonCompany =
    labeledTitle === undefined && useJobPython
      ? stripLeadingDecoration(first.line.trim()).trim() || null
      : null;

  const strippedTitle = stripLeadingDecoration(titleEntry.line.trim());
  const prefixed = stripTitlePrefixes(strippedTitle);
  let titleText = prefixed.text;

  const titlePhrase = splitCompanyPhrase(titleText);
  let titlePhraseCompany: string | null = null;
  if (titlePhrase && titlePhrase.rest !== "" && isTechTitle(titlePhrase.rest)) {
    titlePhraseCompany = titlePhrase.company;
    titleText = titlePhrase.rest;
  }

  const companyLabel = findCompanyLabel(lines);
  const phraseCompany = findPhraseCompany(lines);

  const allTitleQuotes = quotesIn(prefixed.text);
  const titleQuotes =
    prefixed.requiresQuotesAreTitle && prefixed.text.startsWith("«")
      ? allTitleQuotes.slice(1)
      : allTitleQuotes;
  const nextMeaningful = meaningful.find((entry) => entry.index > titleEntry.index);
  const nextLineQuotes = nextMeaningful ? quotesIn(nextMeaningful.line) : [];
  const quotesCompany = titleQuotes[0] ?? nextLineQuotes[0] ?? null;

  let legalCompany: string | null = null;
  const legal = LEGAL_FORM.exec(titleText);
  if (legal) {
    const before = titleText.slice(0, legal.index).trim();
    const after = titleText.slice(legal.index).trim();
    if (before !== "" && isTechTitle(before) && after !== "") {
      legalCompany = after;
      titleText = before;
    }
  }

  const title = cutTitle(titleText);
  if (!isTechTitle(title)) return null;

  const company =
    companyLabel ??
    jobPythonCompany ??
    phraseCompany ??
    titlePhraseCompany ??
    legalCompany ??
    quotesCompany ??
    "";

  const workFormat = workFormatFromText(text);
  const locationLines = lines.filter((line, index) => {
    const trimmed = line.trim();
    if (trimmed === "" || isDecorationOnly(trimmed)) return false;
    if (index === titleEntry.index) return true;
    if (isHashtagOnly(trimmed)) return true;
    const stripped = stripLeadingDecoration(trimmed);
    return LOCATION_LABEL.test(stripped) || hasAnyFormatWord(trimmed);
  });

  const location = extractLocation(locationLines);
  let city: string | null = null;
  if (workFormat === "hybrid" || workFormat === "office") {
    for (const line of locationLines) {
      const found = findCity(line);
      if (found) {
        city = found.name;
        break;
      }
    }
  }

  return { title, company, workFormat, city, location };
}
