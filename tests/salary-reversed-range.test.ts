import { expect, test } from "vitest";
import { salaryFromText } from "@/jobs/salary-text";

test.each([
  "Revenue of 3.000.000 € and 45.000 users.",
  "Revenue of $3,000,000 and 45,000 users.",
])("a range whose start is above its end is not a salary: %s", (text) => {
  expect(salaryFromText(text)).toBeNull();
});

test("a reversed range does not hide the real salary", () => {
  expect(
    salaryFromText("Revenue of $3,000,000 and 45,000 users. Salary: $90,000 - $110,000"),
  ).toEqual({ min: 90000, max: 110000, currency: "USD", period: "annual" });
});
