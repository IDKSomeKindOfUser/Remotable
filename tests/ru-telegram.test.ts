import { readFileSync } from "node:fs";
import { countries } from "countries-list";
import { expect, test } from "vitest";
import { locationCountries } from "@/evals/metrics";
import { workFormatOf } from "@/jobs/job";
import { salaryFromText } from "@/jobs/salary-text";
import { isTechTitle } from "@/jobs/tech-title";
import { parseRaw } from "@/sources/parse-raw";
import { fromChannelPost } from "@/sources/telegram";
import dataset from "../evals/jobs-ru.json";

function post(text: string, id = "wntddev/1") {
  return { id, date: "2026-12-19T10:00:00Z", text };
}

function vacancy(details: string) {
  return post(`Разработчик Python\n\n${details}`);
}

const workRecords = dataset.jobs.filter((record) => record.part === "work");

test.each(workRecords)("15.3 rules 1–7 and 10–13: parses the labeled work post $id", ({
  input,
  expected,
  raw,
}) => {
  const job = fromChannelPost(raw);
  if (!job) throw new Error(`No job parsed for ${raw.id}`);

  expect.soft(job.title).toBe(input.title);
  expect.soft(job.company).toBe(input.company);
  expect.soft(new Set(job.seniority)).toEqual(new Set(expected.level));
  expect.soft(workFormatOf(job)).toBe(expected.workFormat ?? "remote");
  expect.soft(job.city ?? null).toBe(expected.city ?? null);
  expect.soft(job.location.kind).toBe(expected.location.kind);
  expect
    .soft(locationCountries(job.location))
    .toEqual([...new Set(expected.location.countries)].sort());
  expect.soft(job.salary).toEqual(expected.salary);
});

test("15.3 rule 1: object raw parses through the channel adapter", () => {
  const raw = post("Разработчик Python", "wntddev/2562");
  const job = parseRaw("telegram", raw);
  expect(job).toMatchObject({
    source: "telegram",
    externalId: "wntddev/2562",
    url: "https://t.me/wntddev/2562",
    title: "Разработчик Python",
  });
  expect(job).toEqual(fromChannelPost(raw));
});

test.each([
  ["telegram-remoteit.html", "Remoteit/14284", "WISEBITS"],
  ["telegram-remotejobss.html", "remotejobss/13527", "Neutrality"],
])("15.3 rule 1: string raw still parses %s with its existing adapter", (file, id, company) => {
  const page = readFileSync(new URL(`fixtures/${file}`, import.meta.url), "utf8");
  const block = page.split('data-post="').find((entry) => entry.startsWith(`${id}"`));
  if (!block) throw new Error(`Fixture ${file} has no message ${id}`);

  expect(parseRaw("telegram", `data-post="${block}`)).toMatchObject({ externalId: id, company });
});

test.each([
  ["\n#вакансия #Python\n👇👇\nНовая вакансия\n📑 Вакансия: QA-инженер", "QA-инженер"],
  ["Требуется «Разработчик Python» • Удалённо", "Разработчик Python"],
  ["Вакансия Разработчик Python, удалённо", "Разработчик Python"],
  ["QA-инженер, Москва", "QA-инженер"],
  ["QA-инженер (Москва)", "QA-инженер"],
  ["QA-инженер (2 позиции)", "QA-инженер"],
  ["QA-инженер (Middle+)", "QA-инженер (Middle+)"],
  ["Looking for: Software Engineer | Remote", "Software Engineer"],
])("15.3 rules 2 and 10: extracts the title from %j", (text, title) => {
  expect(fromChannelPost(post(text))).toMatchObject({ title, company: "" });
});

test.each([
  {
    id: "job_python/1",
    text: "Полюс\nРазработчик Python ООО Кварц\nКомпания: Маяк\n💎 Атлас ищет разработчика",
    title: "Разработчик Python",
    company: "Маяк",
  },
  {
    id: "job_python/1",
    text: "#middle\nПолюс\nРазработчик Python\n💎 Атлас ищет разработчика",
    title: "Разработчик Python",
    company: "Полюс",
  },
  {
    text: "Разработчик Python ООО Кварц\n\n💎 Компания «Атлас» ищет разработчика",
    title: "Разработчик Python",
    company: "Атлас",
  },
  {
    text: "Разработчик Python ООО Кварц\n«Полюс»",
    title: "Разработчик Python",
    company: "ООО Кварц",
  },
  {
    text: "Разработчик Python, удалённо, «Маяк»",
    title: "Разработчик Python",
    company: "Маяк",
  },
  {
    text: "Требуется «Разработчик Python»\n«Маяк»",
    title: "Разработчик Python",
    company: "Маяк",
  },
  {
    text: "Атлас ищет разработчика Python",
    title: "разработчика Python",
    company: "Атлас",
  },
])("15.3 rule 10: extracts company $company from $text", ({ id, text, title, company }) => {
  expect(fromChannelPost(post(text, id))).toMatchObject({ title, company });
});

test.each([
  ["Старший разработчик python", true],
  ["Стажер системного администратора / IT-инженер", true],
  ["Главный сетевой администратор", true],
  ["QA-инженер", true],
  ["Аналитик 1С", true],
  ["Инженер-сметчик", false],
  ["Менеджер по продажам", false],
  ["Бухгалтер", false],
  ["Senior Software Engineer", true],
  ["Sales Manager", false],
])("15.3 rules 2 and 12: isTechTitle(%j) is %s", (title, expected) => {
  expect(isTechTitle(title)).toBe(expected);
});

test.each([
  "Менеджер по продажам\nТребования: Python",
  "",
  "#python #middle\n#удаленка",
])("15.3 rules 1 and 2: returns null for %j", (text) => {
  expect(fromChannelPost(post(text))).toBeNull();
});

test.each([
  ["Джун", ["Junior"]],
  ["Младший", ["Junior"]],
  ["Стажёр", ["Junior"]],
  ["Intern", ["Junior"]],
  ["Мидл", ["Mid"]],
  ["Middle", ["Mid"]],
  ["Middle+", ["Mid"]],
  ["Сеньор", ["Senior"]],
  ["Синьор", ["Senior"]],
  ["Старший", ["Senior"]],
  ["Ведущий", ["Senior"]],
  ["Главный", ["Principal"]],
  ["Тимлид", ["Lead"]],
  ["Техлид", ["Lead"]],
  ["Team Lead", ["Lead"]],
  ["Руководитель группы", ["Lead"]],
  ["CTO", []],
  ["Технический директор", []],
  ["Middle+ / Senior", ["Mid", "Senior"]],
])("15.3 rule 3: reads seniority from title marker %j", (marker, levels) => {
  const job = fromChannelPost(post(`${marker} — разработчик Python`));
  if (!job) throw new Error("No job parsed");
  expect(new Set(job.seniority)).toEqual(new Set(levels));
});

test.each([
  ["Старший разработчик Python\n#джун\nУровень: Middle", ["Senior"]],
  ["Разработчик Python\n#мидл #сеньор\nГрейд: Junior", ["Mid", "Senior"]],
  ["Разработчик Python\nУровень: джун", ["Junior"]],
  ["Разработчик Python\nГрейд: мидл", ["Mid"]],
  ["Разработчик Python\nLevel: Senior", ["Senior"]],
  ["Разработчик Python\nНужен специалист уровня Middle+ / Senior.", ["Mid", "Senior"]],
  ["Разработчик Python\nВедущий специалист проведёт собеседование.", []],
])("15.3 rules 3 and 11: resolves seniority in %j", (text, levels) => {
  const job = fromChannelPost(post(text));
  if (!job) throw new Error("No job parsed");
  expect(new Set(job.seniority)).toEqual(new Set(levels));
});

test.each([
  ["Формат: офис, гибрид, удалённо\nГород: Москва", "remote", null],
  ["Формат: офис, удалёнка\nГород: Москва", "remote", null],
  ["Формат: офис, удаленка\nГород: Москва", "remote", null],
  ["Формат: офис\n#удаленка\nГород: Москва", "remote", null],
  ["Формат: гибрид или дистанционно\nГород: Москва", "remote", null],
  ["Формат: офис или гибрид\nЛокация: Казань, Москва\nГород: Алматы", "hybrid", "Казань"],
  ["Формат: офис\nКоманда начинала в Москве.\nГород: Бишкек", "office", "Бишкек"],
  ["Формат: офис\nМестоположение: СПб", "office", "Санкт-Петербург"],
  ["Arrangement: onsite\nLocation: Минск", "office", "Минск"],
  ["Arrangement: office, collaborating remotely\nГород: Ташкент", "office", "Ташкент"],
  ["We collaborate remotely.\nГород: Москва", "unknown", null],
  ["Город: Алматы", "unknown", null],
  ["Работа в продуктовой команде.", "unknown", null],
])("15.3 rules 4 and 5: extracts format and city from %j", (details, format, city) => {
  const job = fromChannelPost(vacancy(details));
  if (!job) throw new Error("No job parsed");
  expect.soft(workFormatOf(job)).toBe(format);
  expect.soft(job.city ?? null).toBe(city);
});

test.each([
  ["Местоположение: РФ", ["RU"]],
  ["Локация: Россия", ["RU"]],
  ["#РБ", ["BY"]],
  ["Город: Алматы", ["KZ"]],
  ["Формат: удалённо, Кыргызстан", ["KG"]],
  ["Формат работы: удалённо, СНГ", ["AM", "AZ", "BY", "KG", "KZ", "MD", "RU", "TJ", "UZ"]],
  ["Локация: СНГ, кроме РФ", ["AM", "AZ", "BY", "KG", "KZ", "MD", "TJ", "UZ"]],
  [
    "Location: кроме РФ и РБ",
    Object.keys(countries).filter((code) => !["RU", "BY"].includes(code)),
  ],
  ["Удалённо, вне РФ", Object.keys(countries).filter((code) => code !== "RU")],
])("15.3 rules 6 and 12: extracts the country set from %j", (details, codes) => {
  const job = fromChannelPost(vacancy(details));
  if (!job) throw new Error("No job parsed");
  expect(job.location.kind).toBe("countries");
  expect(new Set(locationCountries(job.location))).toEqual(new Set(codes));
});

test.each([
  ["Удалённо из любой точки мира", "worldwide"],
  ["Локация: любая страна", "worldwide"],
  ["Локация: ТК РФ", "unknown"],
  ["Локация: ИП", "unknown"],
  ["Локация: СМЗ", "unknown"],
  ["Формат: удалённо, по МСК", "unknown"],
  ["Делаем продукт для пользователей в России и Казахстане.", "unknown"],
  ["", "unknown"],
])("15.3 rules 6 and 12: classifies location in %j as %s", (details, kind) => {
  expect(fromChannelPost(vacancy(details))).toMatchObject({ location: { kind } });
});

test.each([
  ["Зарплата: 250 000 ₽", 250000, 250000, "RUB", "monthly"],
  ["Зарплата: от 100 тыс. руб", 100000, null, "RUB", "monthly"],
  ["Зарплата: до 120 т.р.", null, 120000, "RUB", "monthly"],
  ["Зарплата: 100–150к руб. на руки", 100000, 150000, "RUB", "monthly"],
  ["Зарплата: 100–150k р. гросс", 100000, 150000, "RUB", "monthly"],
  ["Зарплата: от 100 до 150 тыс. RUB в месяц", 100000, 150000, "RUB", "monthly"],
  ["Зарплата: $3k–$4k", 3000, 4000, "USD", "monthly"],
  ["Зарплата: до 30 €/час", null, 30, "EUR", "hourly"],
  ["Зарплата: 70 000 USD в год", 70000, 70000, "USD", "annual"],
  ["Зарплата: 80 000 сом", 80000, 80000, "KGS", "monthly"],
  ["Зарплата: 90 000 KGS", 90000, 90000, "KGS", "monthly"],
  ["Зарплата: 600 000 ₸", 600000, 600000, "KZT", "monthly"],
  ["Зарплата: 700 000 тенге", 700000, 700000, "KZT", "monthly"],
  ["Зарплата: 800 000 KZT", 800000, 800000, "KZT", "monthly"],
  ["Зарплата: 6 000 000 сум", 6000000, 6000000, "UZS", "monthly"],
  ["Зарплата: 7 000 000 UZS", 7000000, 7000000, "UZS", "monthly"],
  ["Зарплата: 4 000 BYN", 4000, 4000, "BYN", "monthly"],
  ["Город: Алматы\nЗарплата: 150к на стажировке, от 450к", 150000, null, "KZT", "monthly"],
  ["Локация: Кыргызстан\nЗарплата: 100 000", 100000, 100000, "KGS", "monthly"],
  ["Город: Ташкент\nЗарплата: 7 000 000", 7000000, 7000000, "UZS", "monthly"],
  ["Локация: РБ\nЗарплата: 4 000", 4000, 4000, "BYN", "monthly"],
  ["Зарплата: 100 000", 100000, 100000, "RUB", "monthly"],
  ["Зарплата: 180–200 тыс. ₽ или 150–240 тыс. ₽", 150000, 240000, "RUB", "monthly"],
  ["Зарплата: 240–260 тыс. ₽/мес или 1 500 ₽/час", 240000, 260000, "RUB", "monthly"],
])("15.3 rules 7 and 13: parses pay from %j", (details, min, max, currency, period) => {
  expect(fromChannelPost(vacancy(details))).toMatchObject({
    salary: { min, max, currency, period },
  });
});

test.each([
  "#100k #150к",
  "Опыт от 3 лет. График 5/2.",
])("15.3 rules 7 and 13: %j gives no salary", (details) => {
  expect(fromChannelPost(vacancy(details))).toMatchObject({ salary: null });
});

test("15.3 rule 7: an English range without a period keeps its annual default", () => {
  expect(salaryFromText("The salary range is $80k–$120k USD.")).toEqual({
    min: 80000,
    max: 120000,
    currency: "USD",
    period: "annual",
  });
});
