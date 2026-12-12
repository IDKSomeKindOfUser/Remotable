import { extractSkills } from "./extract";

/** Known skills in a resume text, each once, in catalog order. */
export function skillsFromResume(text: string): string[] {
  return extractSkills("", text).map((skill) => skill.name);
}
