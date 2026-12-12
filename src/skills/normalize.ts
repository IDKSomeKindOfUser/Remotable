import { SKILLS } from "./catalog";

/** Lowercased skill name without whitespace, dots, dashes and underscores. */
export function skillKey(raw: string): string {
  return raw.toLowerCase().replace(/[\s._-]/g, "");
}

const nameByKey = new Map<string, string>();

for (const skill of SKILLS) {
  for (const spelling of [skill.name, ...skill.aliases]) {
    const key = skillKey(spelling);
    const existing = nameByKey.get(key);

    if (existing !== undefined && existing !== skill.name) {
      throw new Error(`Skills "${existing}" and "${skill.name}" share the key "${key}"`);
    }

    nameByKey.set(key, skill.name);
  }
}

/** Canonical skill name for a spelling, or null when the skill is unknown. */
export function normalizeSkill(raw: string): string | null {
  const key = skillKey(raw);

  if (key === "") {
    return null;
  }

  return nameByKey.get(key) ?? null;
}
