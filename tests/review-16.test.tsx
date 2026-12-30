import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { JobCard } from "@/app/_components/job-card";
import { buildFeed, type FeedFilters, type FeedItem, type FeedJob } from "@/jobs/feed";
import { isClosedPost, isPastDeadline } from "@/sources/closed";

function job(externalId: string, overrides: Partial<FeedJob> = {}): FeedJob {
  return {
    source: "himalayas",
    externalId,
    url: `https://example.com/${externalId}`,
    title: "Engineer",
    company: "Finch",
    location: { kind: "countries", countries: ["DE"] },
    seniority: [],
    salary: null,
    publishedAt: new Date("2026-12-29T00:00:00Z"),
    expiresAt: new Date("2027-01-29T00:00:00Z"),
    skills: [],
    ...overrides,
  };
}

test("a filter never shows more cards than there are in total", () => {
  const skills = (...names: string[]) => names.map((name) => ({ name, required: true }));
  const jobs = [
    job("abcd", {
      skills: skills("A", "B", "C", "D"),
      publishedAt: new Date("2026-12-30T00:00:00Z"),
    }),
    job("abc", { company: "Finch LLC", skills: skills("A", "B", "C") }),
    job("bcd", { company: "Finch LLC", skills: skills("B", "C", "D") }),
  ];
  const filters: FeedFilters = {
    query: "LLC",
    country: "DE",
    verdicts: [],
    seniority: [],
    sort: "new",
  };
  const feed = buildFeed(jobs, { country: "DE", skills: [] }, filters, { group: true });
  expect(feed.total).toBe(1);
  expect(feed.items).toHaveLength(1);
  expect(feed.items[0]?.variants).toHaveLength(1);
});

test("links to rows in the same place have different names", () => {
  const row = (id: string, source: FeedJob["source"]): FeedItem => ({
    job: job(id, { source }),
    result: {
      verdict: "maybe",
      countryBlocked: false,
      matched: [],
      missingRequired: [],
      missingOptional: [],
    },
  });
  const html = renderToStaticMarkup(
    <JobCard
      item={{
        ...row("main", "himalayas"),
        variants: [row("a", "himalayas"), row("b", "himalayas"), row("c", "company")],
      }}
      country="DE"
      lang="en"
      onOpen={() => {}}
    />,
  );
  const list = html.slice(html.indexOf("<details"), html.indexOf("</details>"));
  const names = [...list.matchAll(/<a [^>]*>([^<]*)<\/a>/g)].map((match) => match[1]);
  expect(names).toHaveLength(3);
  expect(new Set(names).size).toBe(3);
  for (const name of names) expect(name).toContain("Germany");
});

describe("live posts that mention closing", () => {
  test.each([
    "Если вакансия закрыта, мы обновим пост",
    "Applications accepted until the position is filled.",
    "Apply now. Hiring is ongoing until the role is filled.",
    "We will remove this post once the vacancy is filled.",
    "Когда набор закрыт, пост удаляется",
    "Apply until the senior position is filled.",
    "Apply until the senior backend developer position is filled.",
  ])("stays open: %s", (text) => {
    expect(isClosedPost(text)).toBe(false);
  });

  test.each([
    "Вакансия закрыта",
    "The position has been filled? Yes: position filled.",
    "Пока что вакансия закрыта",
  ])("is still closed: %s", (text) => {
    expect(isClosedPost(text)).toBe(true);
  });
});

test.each([
  "Deadline: 01.01.202",
  "Принимаем заявки до 2020-01-011",
  "Deadline: 1 января 20200",
])("a broken date does not expire a post: %s", (text) => {
  expect(isPastDeadline(text, new Date("2026-12-30T00:00:00Z"))).toBe(false);
});

test.each(["Deadline: 01.01.2020", "Deadline: 01.01.20"])("a past date expires: %s", (text) => {
  expect(isPastDeadline(text, new Date("2026-12-30T00:00:00Z"))).toBe(true);
});
