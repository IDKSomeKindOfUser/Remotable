import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import { type Lang, messages } from "@/i18n/messages";
import type { FeedItem } from "@/jobs/feed";
import type { Verdict } from "@/jobs/verdict";

function row(id: string, verdict: Verdict, countries: string[]): FeedItem {
  return {
    job: {
      source: "himalayas",
      externalId: id,
      url: `https://example.com/${id}`,
      title: "Engineer",
      company: "Example",
      location: { kind: "countries", countries },
      seniority: [],
      salary: null,
      publishedAt: new Date("2026-12-29T00:00:00Z"),
      expiresAt: new Date("2027-01-29T00:00:00Z"),
      skills: [],
    },
    result: {
      verdict,
      countryBlocked: false,
      matched: [],
      missingRequired: [],
      missingOptional: [],
    },
  };
}

const card = (lang: Lang, variants?: FeedItem[]) =>
  renderToStaticMarkup(
    <JobCard
      item={{ ...row("main", "fit", ["KG"]), variants }}
      country="KG"
      lang={lang}
      onOpen={() => {}}
    />,
  );

const others = (count: number) =>
  Array.from({ length: count }, (_, index) => row(`other-${index}`, "maybe", ["DE"]));

test("a card with one row has no list of variants", () => {
  expect(card("en")).not.toContain("<details");
});

test.each([
  [1, "Ещё 1 вариант", "1 more option"],
  [2, "Ещё 2 варианта", "2 more options"],
  [5, "Ещё 5 вариантов", "5 more options"],
  [21, "Ещё 21 вариант", "21 more options"],
])("the summary counts %i other rows", (count, ru, en) => {
  expect(card("ru", others(count))).toMatch(new RegExp(`<summary[^>]*>(<[^>]+>)*${ru}<`));
  expect(card("en", others(count))).toMatch(new RegExp(`<summary[^>]*>(<[^>]+>)*${en}<`));
});

test("every other row shows its place as a link, its pay and its verdict", () => {
  const germany = row("de", "maybe", ["DE"]);
  germany.job.salary = { min: 90000, max: 90000, currency: "USD", period: "annual" };
  const states = row("us", "no", ["US"]);

  const html = card("en", [germany, states]);
  const list = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
  const items = list.split("<li").slice(1);

  expect(items).toHaveLength(2);
  expect(items[0]).toMatch(/<a [^>]*href="https:\/\/example\.com\/de"[^>]*>Germany<\/a>/);
  expect(items[0]).toContain("90");
  expect(items[0]).toContain(messages("en").card.maybe);
  expect(items[1]).toMatch(/<a [^>]*href="https:\/\/example\.com\/us"[^>]*>United States<\/a>/);
  expect(items[1]).toContain(messages("en").card.no);
  expect(items[1]).toContain('target="_blank"');
  expect(items[1]).toContain('rel="noopener noreferrer"');
});
