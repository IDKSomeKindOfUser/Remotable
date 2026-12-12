import { expect, test } from "vitest";
import { parseUserSkills, serializeUserSkills } from "@/skills/user-skills";

test("skills survive a round trip in their order, including symbols", () => {
  const skills = ["C++", "C#", "Next.js", "CI/CD", "shadcn/ui", ".NET"];
  expect(parseUserSkills(serializeUserSkills(skills))).toEqual(skills);
});

test("the stored value is safe for a cookie", () => {
  expect(serializeUserSkills(["C++", "Node.js", "CI/CD"])).toMatch(/^[A-Za-z0-9%._~*()'!-]*$/);
});

test("spellings become canonical names; unknown and repeated skills are dropped", () => {
  expect(serializeUserSkills(["react.js", "Postgres", "React", "Cooking", " "])).toBe(
    serializeUserSkills(["React", "PostgreSQL"]),
  );
  expect(parseUserSkills("k8s%2Cpostgres%2Ck8s%2Cknitting")).toEqual(["Kubernetes", "PostgreSQL"]);
});

test("an already decoded value is read as well", () => {
  expect(parseUserSkills("Python,C++,Docker")).toEqual(["Python", "C++", "Docker"]);
});

test("a missing, empty or broken value gives no skills", () => {
  expect(parseUserSkills(undefined)).toEqual([]);
  expect(parseUserSkills("")).toEqual([]);
  expect(parseUserSkills("%E0%A4%A")).toEqual([]);
});
