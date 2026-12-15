import { expect, test } from "vitest";
import { salaryFromText } from "@/jobs/salary-text";

test.each([
  [
    "The salary range for this role is $5,000 - $9,500 per month (Gross in USD) About the company",
    { min: 5000, max: 9500, currency: "USD", period: "monthly" },
  ],
  [
    "This position has a base salary range between $80k and $120k USD. The offer varies on many factors.",
    { min: 80000, max: 120000, currency: "USD", period: "annual" },
  ],
  [
    "In Sweden, the OTE compensation range for this role is SEK 1,555,000 - SEK 1,865,000.  Actual compensation may vary.",
    { min: 1555000, max: 1865000, currency: "SEK", period: "annual" },
  ],
  [
    "Compensation:Â CAD $65,600 - $82,000 Base Salary, Eligible for bonus and equityÂ",
    { min: 65600, max: 82000, currency: "CAD", period: "annual" },
  ],
  [
    "United States Salary Range\n$184,800—$314,400 USD\n\nHow GitLab Supports Full-Time Employees",
    { min: 184800, max: 314400, currency: "USD", period: "annual" },
  ],
  [
    "Pay for contractors is $40 - $60 per hour depending on experience.",
    { min: 40, max: 60, currency: "USD", period: "hourly" },
  ],
  [
    "Salary: €60,000 – €75,000 per year plus bonus",
    { min: 60000, max: 75000, currency: "EUR", period: "annual" },
  ],
])("pay in text %# is read", (text, salary) => {
  expect(salaryFromText(text)).toEqual(salary);
});

test("several pay bands give the lowest minimum and the highest maximum", () => {
  const text = [
    "The estimated pay ranges for this role are as follows:",
    " * Based in Colorado, Hawaii or Vermont: $211,920 - 264,900",
    " * Based in New York or New Jersey: $249,360 - $311,700",
    " * This role may be eligible to participate in the equity plan.",
  ].join("\n");
  expect(salaryFromText(text)).toEqual({
    min: 211920,
    max: 311700,
    currency: "USD",
    period: "annual",
  });
});

test.each([
  "We power more than 300,000 websites and are trusted by 10,000 organizations.",
  "We raised a $100M Series D and have nearly 5,000 customers.",
  "Industry competitive compensation and equity plan, 13 paid holidays.",
  "Budget of $5 million for the team, 20,000 users in 40 countries.",
  "",
])("text without pay gives no salary: %s", (text) => {
  expect(salaryFromText(text)).toBeNull();
});
