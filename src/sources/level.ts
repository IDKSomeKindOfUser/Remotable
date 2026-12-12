const LEVELS: [level: string, pattern: RegExp][] = [
  ["Junior", /\b(junior|jr|intern|entry[- ]level|graduate)\b/i],
  ["Senior", /\b(senior|sr)\b/i],
  ["Staff", /\bstaff\b/i],
  ["Principal", /\bprincipal\b/i],
  ["Lead", /\b(lead|team lead|tech lead)\b/i],
];

/** Seniority levels named in a job title, for sources that do not give them. */
export function levelsFromTitle(title: string): string[] {
  return LEVELS.filter(([, pattern]) => pattern.test(title)).map(([level]) => level);
}

const SOURCE_LEVELS: Record<string, string> = {
  junior: "Junior",
  mid: "Mid",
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

/** A level named in the title wins over the source's own label. */
export function levelsFromTitleOrSource(
  title: string,
  sourceLevel: string | null | undefined,
): string[] {
  const levels = levelsFromTitle(title);
  return levels.length > 0 ? levels : levelFromName(sourceLevel);
}
