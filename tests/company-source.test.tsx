import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import type { Lang } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";

const item: FeedItem = {
  job: {
    source: "company",
    externalId: "epam:1",
    url: "https://example.com/1",
    title: "Engineer",
    company: "Example",
    location: { kind: "worldwide" },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-29T00:00:00Z"),
    expiresAt: new Date("2027-01-29T00:00:00Z"),
    skills: [],
  },
  result: {
    verdict: "no",
    countryBlocked: false,
    matched: [],
    missingRequired: [],
    missingOptional: [],
  },
};

const card = (lang: Lang) =>
  renderToStaticMarkup(<JobCard item={item} country="KG" lang={lang} onOpen={() => {}} />);

test("a company site job names its source in the interface language", () => {
  expect(card("ru")).toContain("Источник: сайт компании");
  expect(card("en")).toContain("via Company site");
});
