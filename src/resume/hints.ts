import { type FoundSkill, skillMentions } from "@/skills/extract";
import { canonical } from "@/skills/user-skills";

export type ResumeHints = {
  /** Required and repeated, but first named low in the resume. */
  raise: FoundSkill[];
  /** Named exactly once. */
  once: FoundSkill[];
  /** In the user's skill list, never named in the resume. */
  unmentioned: FoundSkill[];
  /** Neither in the resume nor in the user's list. */
  absent: FoundSkill[];
};

/** A shorter resume has no meaningful top and bottom. */
const MIN_LENGTH_FOR_RAISE = 600;

function requiredFirst(skills: FoundSkill[]): FoundSkill[] {
  return [
    ...skills.filter((skill) => skill.required),
    ...skills.filter((skill) => !skill.required),
  ];
}

/** Compares a resume with the job's skills. Null when there is nothing to compare. */
export function resumeHints(
  resume: string,
  jobSkills: FoundSkill[],
  userSkills: string[],
): ResumeHints | null {
  const text = resume.trim();
  if (text === "" || jobSkills.length === 0) return null;

  const mentions = new Map<string, { count: number; first: number }>();
  for (const { name, start } of skillMentions(text)) {
    const seen = mentions.get(name);
    if (seen === undefined) mentions.set(name, { count: 1, first: start });
    else seen.count += 1;
  }

  const own = new Set(canonical(userSkills));
  const hints: ResumeHints = { raise: [], once: [], unmentioned: [], absent: [] };
  for (const skill of jobSkills) {
    const found = mentions.get(skill.name);
    if (found === undefined) {
      (own.has(skill.name) ? hints.unmentioned : hints.absent).push(skill);
    } else if (found.count === 1) {
      hints.once.push(skill);
    } else if (
      skill.required &&
      text.length >= MIN_LENGTH_FOR_RAISE &&
      found.first * 3 >= text.length
    ) {
      hints.raise.push(skill);
    }
  }

  return {
    raise: hints.raise,
    once: requiredFirst(hints.once),
    unmentioned: requiredFirst(hints.unmentioned),
    absent: requiredFirst(hints.absent),
  };
}
