import { expect, test } from "vitest";
import { levelsFromTitle } from "@/sources/level";

test.each([
  ["Trainee", ["Junior"]],
  ["Software Trainee", ["Junior"]],
  ["Apprentice Developer", ["Junior"]],
  ["Trainee Data Analyst", ["Junior"]],
  ["Apprentice Software Engineer", ["Junior"]],
  ["Lead Generation Specialist", []],
  ["Senior Lead Generation Manager", ["Senior"]],
  ["Junior Lead Generation Specialist", ["Junior"]],
  ["Lead Generation Intern", ["Junior"]],
  ["Lead Generation Team Lead", ["Lead"]],
  ["Lead Generator", []],
  ["Lead-Gen Specialist", []],
  ["Tech Lead", ["Lead"]],
  ["Team Lead", ["Lead"]],
  ["Lead Engineer", ["Lead"]],
  ["Tech Lead, Lead Generation", ["Lead"]],
])("%s gives %j", (title, levels) => {
  expect(levelsFromTitle(title)).toEqual(levels);
});
