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

function isHeader(trimmed: string): boolean {
  return (
    trimmed.length <= 80 &&
    trimmed.endsWith(":") &&
    !trimmed.startsWith("*") &&
    !trimmed.startsWith("-")
  );
}

/** Finds known skills in a job title and description without any AI. */
export function extractSkills(title: string, description: string): FoundSkill[] {
  /** True when the skill was required at least once, false when only optional. */
  const requiredByName = new Map<string, boolean>();

  const add = (line: string, required: boolean): void => {
    for (const occurrence of findInLine(line)) {
      requiredByName.set(
        occurrence.name,
        (requiredByName.get(occurrence.name) ?? false) || required,
      );
    }
  };

  add(title, true);

  let sectionRequired = true;
  for (const line of description.split("\n")) {
    const trimmed = line.trim();
    if (isHeader(trimmed)) {
      sectionRequired = !OPTIONAL_MARKER.test(trimmed);
    }
    add(line, sectionRequired && !OPTIONAL_MARKER.test(line));
  }

  const result: FoundSkill[] = [];
  for (const skill of SKILLS) {
    const required = requiredByName.get(skill.name);
    if (required !== undefined) result.push({ name: skill.name, required });
  }

  return result;
}
