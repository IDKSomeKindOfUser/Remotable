import { expect, test } from "vitest";
import { levelsFromSourceList, levelsFromTitle } from "@/sources/level";

test.each([
  ["Senior Staff SRE, Architecture Engineering: Hosted Runners", ["Staff"]],
  ["Senior Staff Engineer", ["Staff"]],
  ["Senior / Staff Engineer", ["Senior", "Staff"]],
  ["Working Student (m/w/d) – AI Developer", ["Junior"]],
  ["Werkstudent Data Science", ["Junior"]],
  ["ANDROID DEVELOPER (MIDDLE+)", ["Mid"]],
  ["Mid-level Backend Engineer", ["Mid"]],
  ["Mid Level Data Analyst", ["Mid"]],
  ["Mid-Market Account Executive", []],
  ["Student Success Manager", []],
])("%s gives %j", (title, levels) => {
  expect(levelsFromTitle(title)).toEqual(levels);
});

test.each([
  [["Mid-level"], ["Mid"]],
  [
    ["Mid-level", "Senior"],
    ["Mid", "Senior"],
  ],
  [["Entry-level"], ["Junior"]],
  [["Senior"], ["Senior"]],
  [["Manager"], ["Manager"]],
  [[], []],
])("source labels %j give %j", (names, levels) => {
  expect(levelsFromSourceList(names)).toEqual(levels);
});
