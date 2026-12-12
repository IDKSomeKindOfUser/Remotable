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
