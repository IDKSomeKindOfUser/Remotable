import { expect, test } from "vitest";
import { levelsFromTitle } from "@/sources/level";

test.each([
  ["Staff+ Application Security Engineer", ["Staff"]],
  ["Founding Staff / Principal Engineer", ["Staff", "Principal"]],
  ["Principal Engineer - India", ["Principal"]],
  ["Senior Fullstack Developer (React.js / Node.js)", ["Senior"]],
  ["Sr. Backend Engineer", ["Senior"]],
  ["Junior Python Developer", ["Junior"]],
  ["Jr Data Analyst", ["Junior"]],
  ["Software Engineering Intern", ["Junior"]],
  ["Lead Platform Engineer", ["Lead"]],
  ["Tech Lead, Payments", ["Lead"]],
  ["Concierge Specialist III", []],
  ["Full-Stack Engineer", []],
  ["Juniper Networks Engineer", []],
  ["Internal Tools Engineer", []],
])("%s gives %j", (title, levels) => {
  expect(levelsFromTitle(title)).toEqual(levels);
});
