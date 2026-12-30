import { SKILLS } from "./catalog";

/** A skill found in a job text and whether it is required. */
export type FoundSkill = { name: string; required: boolean };

/** Spellings that match case-sensitively even when longer than three characters. */
const CASE_SENSITIVE = new Set([
  "Go",
  "Node",
  "Rails",
  "Spring",
  "Express",
  "Bun",
  "Lambda",
  "Swift",
  "Rust",
  "Ruby",
  "Dart",
  "Spark",
  "Flask",
  "Remix",
  "Astro",
  "Phoenix",
  "Helm",
  "Jest",
  "Shell",
  "REST",
]);

/** Phrases from real jobs that contain a skill spelling but are not about the skill. */
const NOT_SKILLS = /American Express|Spark Capital|\bGo (?:to|behind)\b/g;

/** Marks a header or line as optional: nice-to-have, bonus, a plus and similar wordings. */
const OPTIONAL_MARKER =
  /nice[\s-]to[\s-]have|\bbonus\b|\ba plus\b|\bpreferred\b|\bnot required\b|\bgood to have\b|\boptional\b/i;
const RUSSIAN_OPTIONAL_MARKER =
  /(?<![\p{L}])(?:плюсом|будет\s+преимуществом|преимуществом\s+будет|как\s+плюс|желательно|приветствуется|не\s*обязательно)(?![\p{L}])/iu;

const RU_HEADER_STARTS = [
  "Чем предстоит заниматься",
  "Наши пожелания",
  "Требования",
  "Обязанности",
  "Задачи",
  "Мы ожидаем",
  "Что нужно",
  "Стек",
  "Будет плюсом",
  "Условия",
  "Мы предлагаем",
  "О компании",
  "О проекте",
  "Что делать",
  "Требуемые навыки",
  "Плюсом будет",
  "Будет преимуществом",
  "Преимуществом будет",
  "Как плюс",
  "Желательно",
  "Приветствуется",
  "Не обязательно",
  "Необязательно",
];

const STRONG_HEADER_STARTS = [
  "Требования",
  "Наши пожелания",
  "Мы ожидаем",
  "Что нужно",
  "Стек",
  "Требуемые навыки",
];

function startsWithPhrase(text: string, phrases: string[]): boolean {
  const lower = text.toLowerCase();
  return phrases.some((phrase) => {
    const prefix = phrase.toLowerCase();
    if (!lower.startsWith(prefix)) return false;
    const next = text[prefix.length];
    return next === undefined || !/\p{L}/u.test(next);
  });
}

function stripLeadingSymbols(text: string): string {
  return text.replace(/^[^\p{L}\p{N}#]+/u, "").trim();
}

function cyrillicPost(title: string, description: string): boolean {
  const text = `${title}\n${description}`;
  const letters = text.match(/\p{L}/gu) ?? [];
  if (letters.length === 0) return false;
  const cyrillic = text.match(/\p{Script=Cyrillic}/gu) ?? [];
  return cyrillic.length / letters.length >= 0.3;
}

function escapeLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function spellingPattern(spelling: string): RegExp {
  const literal = escapeLiteral(spelling);
  const flags = spelling.length <= 3 || CASE_SENSITIVE.has(spelling) ? "g" : "gi";

  if (spelling.length === 1) {
    return new RegExp(
      `(?:(?<![\\s\\S])|(?<=[\\s,(/;]))${literal}(?=$|[\\s,);/:]|\\.(?=\\s|$))`,
      flags,
    );
  }

  return new RegExp(`(?<![A-Za-z0-9])${literal}(?![A-Za-z0-9+#])`, flags);
}

type Matcher = { name: string; pattern: RegExp };

const MATCHERS: Matcher[] = SKILLS.flatMap((skill) =>
  [skill.name, ...skill.aliases].map((spelling) => ({
    name: skill.name,
    pattern: spellingPattern(spelling),
  })),
);

type Occurrence = { start: number; end: number; name: string };

function findInLine(text: string): Occurrence[] {
  const line = text.replace(NOT_SKILLS, (phrase) => " ".repeat(phrase.length));
  const found: Occurrence[] = [];

  for (const matcher of MATCHERS) {
    matcher.pattern.lastIndex = 0;
    let match = matcher.pattern.exec(line);
    while (match !== null) {
      found.push({ start: match.index, end: match.index + match[0].length, name: matcher.name });
      if (match[0].length === 0) matcher.pattern.lastIndex += 1;
      match = matcher.pattern.exec(line);
    }
  }

  found.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start);

  const accepted: Occurrence[] = [];
  for (const candidate of found) {
    const overlaps = accepted.some(
      (kept) => candidate.start < kept.end && kept.start < candidate.end,
    );
    if (!overlaps) accepted.push(candidate);
  }

  return accepted;
}

function headerText(line: string, russian: boolean): string | null {
  const trimmed = line.trim();
  if (trimmed.length === 0 || trimmed.length > 80) return null;
  if (!russian && (trimmed.startsWith("*") || trimmed.startsWith("-"))) return null;
  const stripped = stripLeadingSymbols(trimmed);
  if (trimmed.endsWith(":") || (russian && startsWithPhrase(stripped, RU_HEADER_STARTS))) {
    return stripped;
  }
  return null;
}

function optionalMarkerIndex(line: string): number | null {
  const en = OPTIONAL_MARKER.exec(line)?.index;
  const ru = RUSSIAN_OPTIONAL_MARKER.exec(line)?.index;
  if (en === undefined || ru === undefined) return en ?? ru ?? null;
  return Math.min(en, ru);
}

/** Start of the sentence that contains the marker: after the previous ". " or "; ". */
function sentenceStartBefore(line: string, markerIndex: number): number {
  const prefix = line.slice(0, markerIndex);
  const boundaries = /[.;]\s+/gu;
  let start = 0;
  let match = boundaries.exec(prefix);
  while (match !== null) {
    start = match.index + match[0].length;
    match = boundaries.exec(prefix);
  }
  return start;
}

type SkillState = { optional: boolean; required: boolean; strongRequired: boolean };

/** Finds known skills in a job title and description without any AI. */
export function extractSkills(title: string, description: string): FoundSkill[] {
  const russian = cyrillicPost(title, description);
  const states = new Map<string, SkillState>();

  const record = (name: string, optional: boolean, strong: boolean): void => {
    const state = states.get(name) ?? { optional: false, required: false, strongRequired: false };
    if (optional) {
      state.optional = true;
    } else {
      state.required = true;
      if (strong) state.strongRequired = true;
    }
    states.set(name, state);
  };

  for (const occurrence of findInLine(title)) record(occurrence.name, false, false);

  let sectionOptional = false;
  let sectionStrong = false;

  for (const line of description.split("\n")) {
    const header = headerText(line, russian);
    const stripped = stripLeadingSymbols(line.trim());
    if (header !== null) {
      sectionOptional = russian ? optionalMarkerIndex(line) !== null : OPTIONAL_MARKER.test(line);
      sectionStrong = !sectionOptional && startsWithPhrase(header, STRONG_HEADER_STARTS);
    }
    const longRequirements =
      russian &&
      header === null &&
      !sectionOptional &&
      startsWithPhrase(stripped, STRONG_HEADER_STARTS);
    const effectiveStrong = sectionStrong || longRequirements;

    const occurrences = findInLine(line);
    if (russian) {
      if (sectionOptional) {
        for (const occurrence of occurrences) record(occurrence.name, true, false);
        continue;
      }
      const markerIndex = optionalMarkerIndex(line);
      if (markerIndex !== null) {
        const optionalStart = sentenceStartBefore(line, markerIndex);
        for (const occurrence of occurrences) {
          const optional = occurrence.start >= optionalStart;
          record(occurrence.name, optional, !optional && effectiveStrong);
        }
      } else {
        for (const occurrence of occurrences) record(occurrence.name, false, effectiveStrong);
      }
    } else {
      const required = !sectionOptional && !OPTIONAL_MARKER.test(line);
      for (const occurrence of occurrences) record(occurrence.name, !required, false);
    }
  }

  const result: FoundSkill[] = [];
  for (const skill of SKILLS) {
    const state = states.get(skill.name);
    if (state === undefined) continue;
    const required = russian
      ? state.optional
        ? state.strongRequired
        : state.required
      : state.required;
    result.push({ name: skill.name, required });
  }
  return result;
}

/** Every mention of a known skill in a text, in text order within each line. */
export function skillMentions(text: string): { name: string; start: number }[] {
  const mentions: { name: string; start: number }[] = [];
  let offset = 0;
  for (const line of text.split("\n")) {
    const found = findInLine(line).sort((a, b) => a.start - b.start);
    for (const { name, start } of found) mentions.push({ name, start: offset + start });
    offset += line.length + 1;
  }
  return mentions;
}
