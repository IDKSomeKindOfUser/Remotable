import { expect, test } from "vitest";
import { salaryFromText } from "@/jobs/salary-text";

test.each([
  ["Salary: 60.000 € - 80.000 €", { min: 60000, max: 80000, currency: "EUR", period: "annual" }],
  [
    "Salary: €60.000 - €80.000 per year",
    { min: 60000, max: 80000, currency: "EUR", period: "annual" },
  ],
  [
    "Salary: 2.500 € - 3.000 € gross per month",
    { min: 2500, max: 3000, currency: "EUR", period: "monthly" },
  ],
  [
    "Salary: CHF 100'000 - 120'000",
    { min: 100000, max: 120000, currency: "CHF", period: "annual" },
  ],
  [
    "Salary: CHF 100’000 - 120’000",
    { min: 100000, max: 120000, currency: "CHF", period: "annual" },
  ],
  ["Salary: A$140k - A$160k", { min: 140000, max: 160000, currency: "AUD", period: "annual" }],
  [
    "Salary: A$140,000 - A$160,000 plus superannuation",
    { min: 140000, max: 160000, currency: "AUD", period: "annual" },
  ],
  ["Salary: A$ 140k - A$ 160k", { min: 140000, max: 160000, currency: "AUD", period: "annual" }],
  ["Pay: $50.50 - $60.50 per hour", { min: 50.5, max: 60.5, currency: "USD", period: "hourly" }],
  [
    "Salary: 15.50 € - 20.50 € per hour",
    { min: 15.5, max: 20.5, currency: "EUR", period: "hourly" },
  ],
  [
    "Salary: $1,234.50 - $1,500.75 per month",
    { min: 1234.5, max: 1500.75, currency: "USD", period: "monthly" },
  ],
  ["Pay: $15.5 - $20.5 per hour", { min: 15.5, max: 20.5, currency: "USD", period: "hourly" }],
  [
    "New hires receive a $1,000 - $2,000 referral bonus.",
    { min: 1000, max: 2000, currency: "USD", period: "annual" },
  ],
])("pay in text %# is read", (text, salary) => {
  expect(salaryFromText(text)).toEqual(salary);
});

test.each([
  "We raised 50.000.000 € and serve 2.000 customers in 12 countries.",
  "Our office spans 2.500 m² and we have 1.200 employees.",
])("text without pay gives no salary: %s", (text) => {
  expect(salaryFromText(text)).toBeNull();
});
