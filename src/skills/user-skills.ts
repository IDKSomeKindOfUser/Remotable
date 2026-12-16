import { normalizeSkill } from "./normalize";

/** Cookie with the visitor's skills. Only canonical skill names are stored, never the resume. */
export const USER_SKILLS_COOKIE = "remotable_skills";

/** Canonical names in the given order, without unknown and repeated skills. */
export function canonical(raw: Iterable<string>): string[] {
  const names = new Set<string>();
  for (const spelling of raw) {
    const name = normalizeSkill(spelling.trim());
    if (name !== null) names.add(name);
  }
  return [...names];
}

/** Value for the skills cookie. */
export function serializeUserSkills(skills: string[]): string {
  return encodeURIComponent(canonical(skills).join(","));
}

/** Skills from the cookie value, whether it is still encoded or already decoded. */
export function parseUserSkills(value: string | undefined): string[] {
  if (value === undefined || value === "") return [];
  let text: string;
  try {
    text = decodeURIComponent(value);
  } catch {
    return [];
  }
  return canonical(text.split(","));
}
