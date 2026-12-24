import { expect, test } from "vitest";
import { salaryFromText } from "@/jobs/salary-text";

type Row = [string, number | null, number | null, string, string];

test.each<Row>([
  ["600 000 —\u200d 1 000 000 ₽/\u200dмес на руки", 600000, 1000000, "RUB", "monthly"],
  ["Зарплата: 200.000 руб", 200000, 200000, "RUB", "monthly"],
  ["Зарплата: 150,000 - 200,000 руб", 150000, 200000, "RUB", "monthly"],
  ["Зарплата: 1,5 млн тенге", 1500000, 1500000, "KZT", "monthly"],
  ["Зарплата: 1-1,5 млн тенге", 1000000, 1500000, "KZT", "monthly"],
  ["Зарплата: 2.5-3k$", 2500, 3000, "USD", "monthly"],
  ["Платим До $5000 на месяц", null, 5000, "USD", "monthly"],
  ["Платим От 250 000 ₽ на руки", 250000, null, "RUB", "monthly"],
  ["Зарплата: от 5000/6500$", 5000, 6500, "USD", "monthly"],
  ["Оплата: 1500 в час", 1500, 1500, "RUB", "hourly"],
  ["Оклад 200 000 ₽ и премия до 50 000 ₽", 200000, 200000, "RUB", "monthly"],
])("reads the amount: %s", (text, min, max, currency, period) => {
  expect(salaryFromText(text)).toEqual({ min, max, currency, period });
});

test.each([
  "Зарплата: по договорённости, опыт от 3 до 5 лет",
  "Бонус 50 000 руб за друга",
  "Компенсируем спорт до 30 000 руб в год",
  "Мок-собеседование стоит 2 000 ₽",
  "Выручка компании 500 000 000 ₽ в год",
])("does not take another number for the pay: %s", (text) => {
  expect(salaryFromText(text)).toBeNull();
});
