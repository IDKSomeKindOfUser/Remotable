import { expect, test } from "vitest";
import { SKILLS } from "@/skills/catalog";
import { normalizeSkill } from "@/skills/normalize";

test.each([
  ["React.js", "React"],
  ["ReactJS", "React"],
  ["React JS", "React"],
  ["react", "React"],
  ["  React  ", "React"],
])("%s is React", (raw, name) => {
  expect(normalizeSkill(raw)).toBe(name);
});

test.each([
  ["Go", "Go"],
  ["golang", "Go"],
  ["GoLang", "Go"],
])("%s is Go", (raw, name) => {
  expect(normalizeSkill(raw)).toBe(name);
});

test("C, C++ and C# are three different skills", () => {
  expect(normalizeSkill("C")).toBe("C");
  expect(normalizeSkill("c")).toBe("C");
  expect(normalizeSkill("C++")).toBe("C++");
  expect(normalizeSkill("cpp")).toBe("C++");
  expect(normalizeSkill("C#")).toBe("C#");
  expect(normalizeSkill("csharp")).toBe("C#");
});

test(".NET and ASP.NET are different skills", () => {
  expect(normalizeSkill(".NET")).toBe(".NET");
  expect(normalizeSkill(".Net")).toBe(".NET");
  expect(normalizeSkill("dotnet")).toBe(".NET");
  expect(normalizeSkill("ASP.NET")).toBe("ASP.NET");
  expect(normalizeSkill("ASP.NET Core")).toBe("ASP.NET");
});

test("common short names and spellings are recognized", () => {
  expect(normalizeSkill("Node.js")).toBe("Node.js");
  expect(normalizeSkill("NodeJS")).toBe("Node.js");
  expect(normalizeSkill("JS")).toBe("JavaScript");
  expect(normalizeSkill("TS")).toBe("TypeScript");
  expect(normalizeSkill("Postgres")).toBe("PostgreSQL");
  expect(normalizeSkill("k8s")).toBe("Kubernetes");
  expect(normalizeSkill("Next.js")).toBe("Next.js");
  expect(normalizeSkill("NextJS")).toBe("Next.js");
  expect(normalizeSkill("sklearn")).toBe("scikit-learn");
});

test("an unknown or empty skill gives null", () => {
  expect(normalizeSkill("Cobolscript")).toBeNull();
  expect(normalizeSkill("")).toBeNull();
  expect(normalizeSkill("   ")).toBeNull();
});

test("every name and alias in the catalog leads back to its own skill", () => {
  for (const skill of SKILLS) {
    for (const spelling of [skill.name, ...skill.aliases]) {
      expect(normalizeSkill(spelling), spelling).toBe(skill.name);
    }
  }
});

test("skill names in the catalog are unique", () => {
  const names = SKILLS.map((skill) => skill.name);
  expect(new Set(names).size).toBe(names.length);
});

test("the catalog covers the main fullstack and AI stack", () => {
  const names = new Set(SKILLS.map((skill) => skill.name));
  for (const name of [
    "TypeScript",
    "Python",
    "React",
    "PostgreSQL",
    "Docker",
    "AWS",
    "PyTorch",
    "LangChain",
  ]) {
    expect(names.has(name), name).toBe(true);
  }
  expect(SKILLS.length).toBeGreaterThanOrEqual(100);
});
