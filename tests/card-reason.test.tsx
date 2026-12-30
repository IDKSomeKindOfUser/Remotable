import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import type { Lang } from "@/i18n/messages";
import type { VerdictResult } from "@/jobs/verdict";

const BASE: VerdictResult = {
  verdict: "no",
  countryBlocked: false,
  matched: [],
  missingRequired: [],
  missingOptional: [],
};

/** The text of the reason line on a card, or null when the card has none. */
function reason(result: Partial<VerdictResult>, lang: Lang = "ru", country = "KG"): string | null {
  const html = renderToStaticMarkup(
    <JobCard
      item={{
        job: {
          source: "himalayas",
          externalId: "1",
          url: "https://example.com/1",
          title: "Engineer",
          company: "Example",
          location: { kind: "countries", countries: ["US"] },
          seniority: [],
          salary: null,
          publishedAt: new Date("2026-12-29T00:00:00Z"),
          expiresAt: new Date("2027-01-29T00:00:00Z"),
          skills: [],
        },
        result: { ...BASE, ...result },
      }}
      country={country}
      lang={lang}
      onOpen={() => {}}
    />,
  );
  const lines = [...html.matchAll(/<p class="card-reason[^"]*">(.*?)<\/p>/g)];
  expect(lines.length).toBeLessThanOrEqual(1);
  return lines[0]?.[1]?.replace(/<svg.*?<\/svg>|<[^>]+>/g, "") ?? null;
}

test("a fitting job has no reason, even with a skill missing", () => {
  expect(reason({ verdict: "fit", matched: ["Go"], missingRequired: ["AWS"] })).toBeNull();
});

test("a blocked country is the reason, ahead of missing skills", () => {
  const result = { countryBlocked: true, missingRequired: ["Go"] };
  expect(reason(result, "ru")).toBe("Не берут из Кыргызстана");
  expect(reason(result, "en")).toBe("Kyrgyzstan not eligible");
});

test.each([
  ["KZ", "Не берут из Казахстана"],
  ["UZ", "Не берут из Узбекистана"],
  ["TJ", "Не берут из Таджикистана"],
  ["RU", "Не берут из России"],
  ["UA", "Не берут из Украины"],
  ["BY", "Не берут из Беларуси"],
  ["AM", "Не берут из Армении"],
  ["AZ", "Не берут из Азербайджана"],
  ["GE", "Не берут из Грузии"],
  ["MD", "Не берут из Молдовы"],
  ["TM", "Не берут из Туркменистана"],
])("the Russian line declines the name of %s", (country, expected) => {
  expect(reason({ countryBlocked: true }, "ru", country)).toBe(expected);
});

test("a country without a declined name is called yours", () => {
  expect(reason({ countryBlocked: true }, "ru", "DE")).toBe("Не берут из вашей страны");
  expect(reason({ countryBlocked: true }, "en", "DE")).toBe("Germany not eligible");
});

test("a job with no found skills says so", () => {
  expect(reason({ verdict: "maybe" }, "ru")).toBe("Навыки не найдены");
  expect(reason({ verdict: "maybe" }, "en")).toBe("No skills found");
});

test("missing required skills are named before optional ones", () => {
  const result = { missingRequired: ["Go", "AWS"], missingOptional: ["Docker"] };
  expect(reason(result, "ru")).toBe("Не хватает: Go, AWS");
  expect(reason(result, "en")).toBe("Missing: Go, AWS");
});

test("a long list of missing skills is cut to two names", () => {
  const result = { missingRequired: ["Go", "AWS", "Kafka", "Redis"] };
  expect(reason(result, "ru")).toBe("Не хватает: Go, AWS +2");
  expect(reason(result, "en")).toBe("Missing: Go, AWS +2");
});

test("optional skills are named when no required one is missing", () => {
  const result = { verdict: "maybe" as const, matched: ["Go"], missingOptional: ["Docker"] };
  expect(reason(result, "ru")).toBe("Не хватает: Docker");
});

test("nothing missing but no fit means too few core skills", () => {
  const result = { verdict: "maybe" as const, matched: ["Git", "SQL"] };
  expect(reason(result, "ru")).toBe("Мало ключевых навыков");
  expect(reason(result, "en")).toBe("Too few core skills");
});
