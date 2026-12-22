import { expect, test } from "vitest";
import { salaryFromText } from "@/jobs/salary-text";

test.each([
  "Competitive salary and a signing bonus of up to $20,000.",
  "Competitive salary. Manage budgets up to $500,000.",
  "Competitive compensation. Drive annual revenue from $900,000.",
  "Competitive salary plus equity worth up to $150,000.",
  "Competitive salary plus a home office stipend of up to $2,000.",
])("a one-sided amount that is not the pay itself is ignored: %s", (text) => {
  expect(salaryFromText(text)).toBeNull();
});

test("a bonus after a range does not change the range", () => {
  expect(salaryFromText("Salary: $100-120k plus a signing bonus of up to $20,000.")).toMatchObject({
    min: 100000,
    max: 120000,
  });
});

test("the shared suffix never makes the minimum larger than the maximum", () => {
  expect(salaryFromText("Salary: $900 - 1k per month.")).toMatchObject({ min: 900, max: 1000 });
});
