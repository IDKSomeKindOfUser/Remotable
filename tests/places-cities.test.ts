import { expect, test } from "vitest";
import { countriesIn } from "@/jobs/places";

test.each([
  ["Berlin", ["DE"]],
  ["Leipzig, Germany", ["DE"]],
  ["London", ["GB"]],
  ["Amsterdam", ["NL"]],
  ["Toronto", ["CA"]],
  ["Ann Arbor, MI", ["US"]],
  ["New York, NY", ["US"]],
  ["San Francisco, CA", ["US"]],
  ["Austin, TX or Remote", ["US"]],
  ["Seattle", ["US"]],
])("%s gives %j", (text, codes) => {
  expect(countriesIn(text)).toEqual(codes);
});

test.each([
  "Remote",
  "Anywhere in the World",
  "Remote, Mid-level",
  "MI",
  "Working in teams",
])("%s names no country", (text) => {
  expect(countriesIn(text)).toEqual([]);
});

test("existing country names still win", () => {
  expect(countriesIn("Remote, Canada")).toEqual(["CA"]);
  expect(countriesIn("Remote, Europe, USA")).toContain("US");
});
