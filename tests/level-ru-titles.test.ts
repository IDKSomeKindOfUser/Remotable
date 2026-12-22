import { expect, test } from "vitest";
import { levelsFromPost, levelsFromTitle } from "@/sources/level";

test.each([
  ["Старший инженер", ["Senior"]],
  ["Ведущий разработчик", ["Senior"]],
  ["Сеньор разработчик", ["Senior"]],
  ["Младший разработчик", ["Junior"]],
  ["Стажёр", ["Junior"]],
  ["Стажер-разработчик", ["Junior"]],
  ["Мидл разработчик", ["Mid"]],
  ["Тимлид", ["Lead"]],
  ["Senior / Старший разработчик", ["Senior"]],
  ["Мидл / Senior разработчик", ["Mid", "Senior"]],
  [
    "Тимлид / Principal / Staff / Сеньор / Мидл / Младший разработчик",
    ["Junior", "Mid", "Senior", "Staff", "Principal", "Lead"],
  ],
  ["Разработчик", []],
  ["Суперстарший инженер", []],
  ["Tech Lead", ["Lead"]],
  ["Senior Staff Engineer", ["Staff"]],
  ["Lead Generation Specialist", []],
  ["Trainee", ["Junior"]],
])("%s gives %j", (title, levels) => {
  expect(levelsFromTitle(title)).toEqual(levels);
});

test.each([
  ["Старший разработчик Python", "#джун\nУровень: Middle", ["Senior"]],
  ["Разработчик Python", "#мидл #сеньор\nГрейд: Junior", ["Mid", "Senior"]],
  ["Разработчик Python", "Грейд: мидл", ["Mid"]],
  ["Разработчик Python", "Ведущий специалист проведёт собеседование.", []],
])("post with title %j and body %j gives %j", (title, text, levels) => {
  expect(levelsFromPost(title, text)).toEqual(levels);
});
