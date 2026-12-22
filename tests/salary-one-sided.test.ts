import { expect, test } from "vitest";
import { salaryFromText } from "@/jobs/salary-text";

test.each([
  ["Salary: 100-120k USD", { min: 100000, max: 120000, currency: "USD", period: "annual" }],
  ["Salary: $100-120k", { min: 100000, max: 120000, currency: "USD", period: "annual" }],
  ["Salary: $90,000 - 120k", { min: 90000, max: 120000, currency: "USD", period: "annual" }],
  ["Salary: $100K+", { min: 100000, max: null, currency: "USD", period: "annual" }],
  ["Salary: $100,000+", { min: 100000, max: null, currency: "USD", period: "annual" }],
  ["Salary: up to $180,000", { min: null, max: 180000, currency: "USD", period: "annual" }],
  ["Salary: up to $180k", { min: null, max: 180000, currency: "USD", period: "annual" }],
  ["Salary: from $90,000", { min: 90000, max: null, currency: "USD", period: "annual" }],
  ["Salary: $120k-$150k", { min: 120000, max: 150000, currency: "USD", period: "annual" }],
  ["Rate: $50 - $70 per hour", { min: 50, max: 70, currency: "USD", period: "hourly" }],
])("reads salary in %s", (text, salary) => {
  expect(salaryFromText(text)).toEqual(salary);
});

test.each([
  "We raised $2B in funding",
  "$1M ARR",
  "We serve 100k+ users",
  "Manage budgets up to $500,000",
  "401k match",
])("text without pay gives no salary: %s", (text) => {
  expect(salaryFromText(text)).toBeNull();
});
