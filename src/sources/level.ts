const LEVELS: [level: string, pattern: RegExp][] = [
  [
    "Junior",
    /\b(junior|jr|intern|trainee|apprentice|entry[- ]level|graduate|working\s+student|werkstudent)\b/i,
  ],
  ["Mid", /\b(?:mid[- ]?level|middle)\b/i],
  ["Senior", /\b(senior|sr)\b/i],
  ["Staff", /\bstaff\b/i],
  ["Principal", /\bprincipal\b/i],
  ["Lead", /\b(?:lead(?![\s-]+gen(?:erat\w*)?\b)|team lead|tech lead)\b/i],
];

const LEVEL_ORDER = ["Junior", "Mid", "Senior", "Staff", "Principal", "Lead"];

const RU_LEVELS: [level: string, source: string][] = [
  ["Junior", "джун\\p{L}*|младш\\p{L}*|стаж[её]р\\p{L}*"],
  ["Mid", "мидл\\p{L}*"],
  ["Senior", "сеньор\\p{L}*|синьор\\p{L}*|старш\\p{L}*|ведущ\\p{L}*"],
  ["Principal", "главн\\p{L}*"],
  ["Lead", "тимлид\\p{L}*|техлид\\p{L}*|руководител\\p{L}*\\s+(?:группы|команды)"],
];

const RU_LEVEL_PATTERNS: [level: string, pattern: RegExp][] = RU_LEVELS.map(
  ([level, source]): [string, RegExp] => [
    level,
    new RegExp(`(?<![\\p{L}])(?:${source})(?![\\p{L}])`, "iu"),
  ],
);

/** Seniority levels named in a job title, for sources that do not give them. */
export function levelsFromTitle(title: string): string[] {
  const found = new Set(
    LEVELS.filter(([, pattern]) => pattern.test(title)).map(([level]) => level),
  );
  if (/\bsenior\s+staff\b/i.test(title)) found.delete("Senior");
  for (const [level, pattern] of RU_LEVEL_PATTERNS) {
    if (pattern.test(title)) found.add(level);
  }
  return LEVEL_ORDER.filter((level) => found.has(level));
}

const SOURCE_LEVELS: Record<string, string> = {
  junior: "Junior",
  entry: "Junior",
  mid: "Mid",
  midlevel: "Mid",
  senior: "Senior",
  staff: "Staff",
  lead: "Lead",
  principal: "Principal",
};

/** A source's own seniority label as one capitalized level; unknown labels add nothing. */
export function levelFromName(name: string | null | undefined): string[] {
  const normalized =
    name
      ?.trim()
      .toLowerCase()
      .split(/[\s+-]/)[0] ?? "";
  const level = SOURCE_LEVELS[normalized];
  return level === undefined ? [] : [level];
}

/** Source seniority labels normalized to levels; unknown labels are kept as written. */
export function levelsFromSourceList(names: string[]): string[] {
  const levels: string[] = [];
  for (const name of names) {
    const trimmed = name.trim();
    if (trimmed === "") continue;
    const mapped = levelFromName(trimmed);
    for (const level of mapped.length > 0 ? mapped : [trimmed]) {
      if (!levels.includes(level)) levels.push(level);
    }
  }
  return levels;
}

/** A level named in the title wins over the source's own label. */
export function levelsFromTitleOrSource(
  title: string,
  sourceLevel: string | null | undefined,
): string[] {
  const levels = levelsFromTitle(title);
  return levels.length > 0 ? levels : levelFromName(sourceLevel);
}

/** Levels named by English or Russian words, hashtags and labels. */
function levelsFromMarkers(text: string): string[] {
  const found = new Set(levelsFromTitle(text));
  if (/(?<![\p{L}\p{N}])mid(?![\p{L}\p{N}-])/iu.test(text)) found.add("Mid");
  return LEVEL_ORDER.filter((level) => found.has(level));
}

/** Seniority of a channel vacancy: title, then hashtags, then a level line or phrase. */
export function levelsFromPost(title: string, text: string): string[] {
  const fromTitle = levelsFromMarkers(title);
  if (fromTitle.length > 0) return fromTitle;

  const fromTags = new Set<string>();
  for (const match of text.matchAll(/#([\p{L}\p{N}_+]+)/gu)) {
    for (const level of levelsFromMarkers(match[1] ?? "")) fromTags.add(level);
  }
  if (fromTags.size > 0) return LEVEL_ORDER.filter((level) => fromTags.has(level));

  for (const line of text.split("\n")) {
    const stripped = line
      .trim()
      .replace(/^[^\p{L}\p{N}]+/u, "")
      .trim();
    const label = /^(?:Уровень|Грейд|Level)\s*:\s*(.+)$/iu.exec(stripped);
    if (label?.[1]) {
      const levels = levelsFromMarkers(label[1]);
      if (levels.length > 0) return levels;
    }
  }

  const phrase = /(?<![\p{L}])(?:уровня|уровень)\s+([^.\n;]+)/iu.exec(text);
  return phrase?.[1] ? levelsFromMarkers(phrase[1]) : [];
}
